import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { AccountsService } from "../accounts/accounts.service";
import { CategoriesService, type CategoryDto } from "../categories/categories.service";
import { DATABASE } from "../db/db.module";
import { forecastCell, forecastRow } from "../db/schema/forecast";
import { transaction } from "../db/schema/transaction";
import { monthKey } from "../forecast/dates";
import { sectionTypeFor } from "../forecast/forecast-rows.service";
import { sectionIdFor } from "../forecast/forecast-sections.service";
import { planAmounts } from "../forecast/plan-amounts";
import type { LineRow } from "../forecast/recurring-line";
import { FxService } from "../fx/fx.service";
import { assertPersonFilter, markedTo, type PersonFilter } from "../household/person-filter";
import { SettingsService } from "../settings/settings.service";
import { countedCategoryId } from "../transactions/counted-category";
import {
	categoryLines,
	copyAmounts,
	hasCopyableAmounts,
	latestPlannedBefore,
	ownCellIds,
	ownedCell,
	ownLineOf,
	yearMonthOf,
} from "./budget-lines";
import type {
	BudgetCategoryRow,
	BudgetDto,
	BudgetGroupKey,
	BudgetGroupSummary,
	BudgetMonth,
} from "./budgets.types";

const GROUP_ORDER: BudgetGroupKey[] = ["income", "fixed", "flexible", "non_monthly"];
const notTransfer = sql`not (${transaction.tags} && array['transfer','savings_transfer']::text[])`;

/** A Category's plan this month: the sum of its lines, and the Budget id when its own line has one. */
type CategoryPlan = { id: string | null; planned: number };

function pad(value: number) {
	return String(value).padStart(2, "0");
}

function monthStartOf(year: number, month: number) {
	return `${year}-${pad(month)}-01`;
}

function previousMonthStart(monthStart: string) {
	const year = Number(monthStart.slice(0, 4));
	const month = Number(monthStart.slice(5, 7));
	return month === 1 ? monthStartOf(year - 1, 12) : monthStartOf(year, month - 1);
}

function currentMonthStart() {
	const now = new Date();
	return monthStartOf(now.getUTCFullYear(), now.getUTCMonth() + 1);
}

function groupOf(row: CategoryDto): BudgetGroupKey {
	return row.kind === "income" ? "income" : (row.budgetGroup ?? "flexible");
}

function remainingFor(group: BudgetGroupKey, planned: number, actual: number) {
	return group === "income" ? actual - planned : planned - actual;
}

/**
 * Budget reads and writes plan lines (CAP-97): a Category's planned amount is the sum of its
 * lines for the month, and a Budget id is the amount stored on the Category's own line.
 */
@Injectable()
export class BudgetsService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly accounts: AccountsService,
		private readonly categories: CategoriesService,
		private readonly settings: SettingsService,
		private readonly fx: FxService,
	) {}

	/** The household's month; with a person, their own actuals come next to the household's. */
	async month(
		userId: string,
		year: number,
		month: number,
		person?: PersonFilter,
	): Promise<BudgetMonth> {
		await assertPersonFilter(this.db, userId, person);
		const monthStart = monthStartOf(year, month);
		const [categories, base] = await Promise.all([
			this.categories.list(userId),
			this.accounts.baseCurrency(userId),
		]);
		await this.copyForwardIfEmpty(userId, monthStart);
		const plans = await this.plans(userId, base, categories, year, month);
		const omitted = new Set<string>();
		const actuals = await this.actuals(userId, year, month, base, omitted);
		const personActuals = person
			? await this.actuals(userId, year, month, base, omitted, person)
			: undefined;

		const archivedIds = new Set(categories.filter((row) => row.isArchived).map((row) => row.id));
		const rows = categories
			.filter((row) => row.kind !== "transfer")
			.map((row) => ({
				...toRow(row, plans.get(row.id), actuals.get(row.id) ?? 0),
				...(personActuals
					? { personActual: signedActual(groupOf(row), personActuals.get(row.id) ?? 0) }
					: {}),
			}))
			.filter((row) => !archivedIds.has(row.categoryId) || isPlanned(row) || row.actual > 0);
		const groups = GROUP_ORDER.map((key) => summarize(key, rows));
		const plannedIncome = groups.find((row) => row.key === "income")?.planned ?? 0;
		const plannedExpense = groups
			.filter((row) => row.key !== "income")
			.reduce((sum, row) => sum + row.planned, 0);

		return {
			month: monthStart.slice(0, 7),
			baseCurrency: base,
			leftToBudget: plannedIncome - plannedExpense,
			groups,
			unbudgeted: rows
				.filter((row) => !isPlanned(row))
				.sort((a, b) => b.actual - a.actual || a.categoryName.localeCompare(b.categoryName)),
			omittedCurrencies: [...omitted].sort(),
		};
	}

	/**
	 * Sets a Category's plan for the month. Its other lines keep their amounts; the Category's
	 * own line (created when missing) takes the rest, so the plan cannot go below the others.
	 */
	async upsert(userId: string, input: { categoryId: string; month: string; amount: number }) {
		const found = await this.categories.owned(userId, input.categoryId);
		const { year, month } = yearMonthOf(input.month);
		const base = await this.accounts.baseCurrency(userId);
		const lines = (await categoryLines(this.db, userId)).filter(
			(line) => line.categoryId === input.categoryId,
		);
		const existingOwn = ownLineOf(lines, found.name);
		const amounts = await this.lineAmounts(userId, base, lines, year);
		const key = monthKey(year, month);
		const others = lines
			.filter((line) => line.id !== existingOwn?.id)
			.reduce((sum, line) => sum + (amounts.get(line.id)?.get(key) ?? 0), 0);
		if (input.amount < others) {
			throw new BadRequestException(
				`${found.name}'s other lines already plan ${(others / 100).toFixed(2)}. Change them in Recurring or Forecasting.`,
			);
		}
		const own = existingOwn ?? (await this.createOwnLine(userId, found));
		const [cell] = await this.db
			.insert(forecastCell)
			.values({ forecastRowId: own.id, year, month, amount: input.amount - others })
			.onConflictDoUpdate({
				target: [forecastCell.forecastRowId, forecastCell.year, forecastCell.month],
				set: { amount: sql`excluded.amount`, updatedAt: new Date() },
			})
			.returning();
		if (!cell) {
			throw new Error("Could not save budget");
		}
		const dto: BudgetDto = {
			id: cell.id,
			categoryId: input.categoryId,
			month: input.month,
			amount: others + cell.amount,
		};
		return dto;
	}

	async update(userId: string, id: string, amount: number) {
		const cell = await ownedCell(this.db, userId, id);
		if (!cell?.categoryId) {
			throw new NotFoundException("Budget not found");
		}
		return this.upsert(userId, {
			categoryId: cell.categoryId,
			month: monthStartOf(cell.year, cell.month),
			amount,
		});
	}

	async remove(userId: string, id: string) {
		const cell = await ownedCell(this.db, userId, id);
		if (!cell) {
			throw new NotFoundException("Budget not found");
		}
		await this.db.delete(forecastCell).where(eq(forecastCell.id, cell.id));
		return { success: true };
	}

	/** Copies last month's amounts into lines that have none in the target month. */
	copyPrevious(userId: string, targetMonth: string) {
		return copyAmounts(this.db, userId, previousMonthStart(targetMonth), targetMonth);
	}

	/**
	 * Copy-forward: opening the current or a later month with no plans copies the latest
	 * earlier month that has plans. Past months are never filled in after the fact.
	 */
	private async copyForwardIfEmpty(userId: string, monthStart: string) {
		if (monthStart < currentMonthStart()) {
			return;
		}
		const { budgetCopyForward } = await this.settings.get(userId);
		if (!budgetCopyForward || (await hasCopyableAmounts(this.db, userId, monthStart))) {
			return;
		}
		const latest = await latestPlannedBefore(this.db, userId, monthStart);
		if (latest) {
			await copyAmounts(this.db, userId, latest, monthStart);
		}
	}

	private async plans(
		userId: string,
		base: string,
		categories: CategoryDto[],
		year: number,
		month: number,
	) {
		const lines = await categoryLines(this.db, userId);
		const amounts = await this.lineAmounts(userId, base, lines, year);
		const key = monthKey(year, month);
		const ownLineByCategory = new Map<string, string>();
		for (const found of categories) {
			const own = ownLineOf(
				lines.filter((line) => line.categoryId === found.id),
				found.name,
			);
			if (own) ownLineByCategory.set(found.id, own.id);
		}
		const cellIds = await ownCellIds(this.db, ownLineByCategory, year, month);
		const plans = new Map<string, CategoryPlan>();
		for (const line of lines) {
			if (!line.categoryId) continue;
			const plan = plans.get(line.categoryId) ?? {
				id: cellIds.get(line.categoryId) ?? null,
				planned: 0,
			};
			plan.planned += amounts.get(line.id)?.get(key) ?? 0;
			plans.set(line.categoryId, plan);
		}
		return plans;
	}

	private lineAmounts(userId: string, base: string, lines: LineRow[], year: number) {
		return planAmounts(this.db, this.fx, { userId, base, fromYear: year, toYear: year, lines });
	}

	private async createOwnLine(
		userId: string,
		found: { id: string } & Parameters<typeof sectionTypeFor>[0],
	) {
		const [line] = await this.db
			.insert(forecastRow)
			.values({
				userId,
				sectionId: await sectionIdFor(this.db, userId, sectionTypeFor(found)),
				name: found.name,
				categoryId: found.id,
			})
			.returning();
		if (!line) {
			throw new Error("Could not create plan line");
		}
		return line;
	}

	/**
	 * Net Money per Category for the month in Base currency, Transfers excluded, Pending
	 * counted. Each day converts at that day's rate, falling back to the latest one.
	 */
	private async actuals(
		userId: string,
		year: number,
		month: number,
		base: string,
		omitted: Set<string>,
		person?: PersonFilter,
	) {
		const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
		const rows = await this.db
			.select({
				categoryId: countedCategoryId,
				currency: transaction.isoCurrencyCode,
				date: transaction.date,
				amount: sql<string>`sum(${transaction.amount})`,
			})
			.from(transaction)
			.where(
				and(
					eq(transaction.userId, userId),
					gte(transaction.date, monthStartOf(year, month)),
					lte(transaction.date, `${year}-${pad(month)}-${pad(daysInMonth)}`),
					notTransfer,
					markedTo(person),
				),
			)
			.groupBy(countedCategoryId, transaction.isoCurrencyCode, transaction.date);

		const net = new Map<string, number>();
		for (const row of rows) {
			const rate =
				(await this.fx.rateFor(row.currency, base, row.date)) ??
				(await this.fx.rateFor(row.currency, base));
			if (rate === null) {
				omitted.add(row.currency);
				continue;
			}
			net.set(
				row.categoryId,
				(net.get(row.categoryId) ?? 0) + Math.round(Number(row.amount) * rate),
			);
		}
		return net;
	}
}

function isPlanned(row: BudgetCategoryRow) {
	return row.id !== null || row.planned > 0;
}

/** Money received for income, spent for the rest. */
function signedActual(group: BudgetGroupKey, net: number) {
	return group === "income" ? net : 0 - net;
}

/** Refunds net against spend; a Category that took in more than it spent reads as 0. */
function toRow(row: CategoryDto, plan: CategoryPlan | undefined, net: number): BudgetCategoryRow {
	const group = groupOf(row);
	const actual = Math.max(0, signedActual(group, net));
	const planned = plan?.planned ?? 0;
	return {
		id: plan?.id ?? null,
		categoryId: row.id,
		categoryName: row.name,
		categoryIcon: row.icon,
		categoryColor: row.color,
		group,
		planned,
		actual,
		remaining: remainingFor(group, planned, actual),
		percentUsed: planned > 0 ? actual / planned : 0,
	};
}

function summarize(key: BudgetGroupKey, rows: BudgetCategoryRow[]): BudgetGroupSummary {
	const inGroup = rows.filter((row) => row.group === key);
	const categories = inGroup.filter(isPlanned);
	const planned = categories.reduce((sum, row) => sum + row.planned, 0);
	const actual = inGroup.reduce((sum, row) => sum + row.actual, 0);
	return {
		key,
		planned,
		actual,
		...personTotal(inGroup),
		remaining: remainingFor(key, planned, actual),
		categories,
	};
}

/** Empty when no person is picked, since then no row carries one. */
function personTotal(rows: BudgetCategoryRow[]): Pick<BudgetGroupSummary, "personActual"> {
	if (rows.every((row) => row.personActual === undefined)) return {};
	return { personActual: rows.reduce((sum, row) => sum + (row.personActual ?? 0), 0) };
}
