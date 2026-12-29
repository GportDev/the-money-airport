import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { category } from "../db/schema/category";
import { forecastRow } from "../db/schema/forecast";
import { transaction } from "../db/schema/transaction";
import { FxService } from "../fx/fx.service";
import { SettingsService } from "../settings/settings.service";
import { countedCategoryId } from "../transactions/counted-category";
import { countedInDebtRowIds } from "./counted-in-debt";
import { monthEndOf, monthKey, todayIso } from "./dates";
import type { ForecastRowFull, ForecastSectionDto, ForecastSectionFull } from "./forecast.types";
import { ForecastSectionsService, sectionIdFor } from "./forecast-sections.service";
import { installmentsOf } from "./installments";
import { type PlanGroup, planGroupOf } from "./line-status.query";
import { OneOffsService } from "./one-offs.service";
import { planAmounts, type UnconvertedLine } from "./plan-amounts";
import type { SectionType } from "./projection";
import { type ActualsByRow, recurringActuals } from "./recurring-actuals";
import { type LineRow, recurringLinkOf } from "./recurring-line";

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/**
 * CAP-101: the Year tab groups plan lines like Budget does. One-offs only carry a direction, so
 * they sit in the first group of their section's type (Non-monthly holds none).
 */
const PLAN_GROUPS: { key: PlanGroup; name: string; type: SectionType; holdsOneOffs: boolean }[] = [
	{ key: "income", name: "Income", type: "revenue", holdsOneOffs: true },
	{ key: "savings", name: "Savings", type: "savings", holdsOneOffs: true },
	{ key: "fixed", name: "Fixed", type: "fixed_expense", holdsOneOffs: true },
	{ key: "flexible", name: "Flexible", type: "variable_expense", holdsOneOffs: true },
	{ key: "non_monthly", name: "Non-monthly", type: "variable_expense", holdsOneOffs: false },
];

const isTransfer = sql<boolean>`${transaction.tags} && array['transfer','savings_transfer']::text[]`;

/** Category id → month → net Base cents; transfers kept apart for savings rows. */
type ActualsByCategory = Map<string, Map<number, { net: number; transferNet: number }>>;

/** What a row needs beyond its own Plan to build its cells. */
type RowContext = {
	pastMonths: number[];
	byCategory: ActualsByCategory;
	byRecurring: ActualsByRow;
	countedInDebt: Set<string>;
	unconverted: Map<string, UnconvertedLine>;
};

type ForecastYearPlan = { sections: ForecastSectionFull[]; omittedCurrencies: string[] };

@Injectable()
export class ForecastYearService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly sections: ForecastSectionsService,
		private readonly oneOffs: OneOffsService,
		private readonly settings: SettingsService,
		private readonly fx: FxService,
	) {}

	/** The Year tab's plan, and the currencies left out of its Base amounts. */
	async plan(userId: string, year: number): Promise<ForecastYearPlan> {
		const omitted = new Set<string>();
		const sections = await this.sections.list(userId);
		const rows = await this.db
			.select()
			.from(forecastRow)
			.where(eq(forecastRow.userId, userId))
			.orderBy(asc(forecastRow.sortOrder), asc(forecastRow.createdAt));
		const { plans, unconverted } = await this.plans(userId, rows, year);
		for (const line of unconverted.values()) omitted.add(line.currency);
		const thisMonth = todayIso().slice(0, 7);
		const pastMonths = MONTHS.filter((month) => monthKey(year, month) < thisMonth);
		const context: RowContext = {
			pastMonths,
			byCategory: await this.actuals(userId, year, pastMonths, omitted),
			byRecurring: await this.recurringActuals(userId, year, pastMonths, omitted),
			countedInDebt: await countedInDebtRowIds(this.db, userId),
			unconverted,
		};
		const oneOffs = await this.oneOffs.list(userId, year);
		const sectionById = new Map(sections.map((section) => [section.id, section]));
		const categories = await this.categoryRefs(userId);
		const groupOf = (row: LineRow, section: ForecastSectionDto) =>
			planGroupOf(row.categoryId ? (categories.get(row.categoryId) ?? null) : null, section.type);

		const groups: ForecastSectionFull[] = [];
		for (const [index, group] of PLAN_GROUPS.entries()) {
			const groupRows = rows.flatMap((row) => {
				const section = sectionById.get(row.sectionId);
				if (!section || groupOf(row, section) !== group.key) return [];
				return [fullRow(row, plans.get(row.id), section, context, year)];
			});
			groups.push({
				id: await sectionIdFor(this.db, userId, group.type),
				key: group.key,
				name: group.name,
				type: group.type,
				sortOrder: index,
				rows: groupRows,
				oneOffs: oneOffs.filter(
					(oneOff) => group.holdsOneOffs && sectionById.get(oneOff.sectionId)?.type === group.type,
				),
				totals: totalsOf(groupRows),
			});
		}
		return { sections: groups, omittedCurrencies: [...omitted].sort() };
	}

	/** Category id → what its Budget group depends on. */
	private async categoryRefs(userId: string) {
		const rows = await this.db
			.select({
				id: category.id,
				kind: category.kind,
				name: category.name,
				budgetGroup: category.budgetGroup,
			})
			.from(category)
			.where(eq(category.userId, userId));
		return new Map(rows.map((row) => [row.id, row]));
	}

	private async plans(userId: string, rows: LineRow[], year: number) {
		const base = (await this.settings.get(userId)).currency;
		const { amounts, unconverted } = await planAmounts(this.db, this.fx, {
			userId,
			base,
			fromYear: year,
			toYear: year,
			lines: rows,
		});
		const plans = new Map<string, Map<number, number>>();
		for (const [rowId, byKey] of amounts) {
			plans.set(
				rowId,
				new Map([...byKey].map(([key, amount]) => [Number(key.slice(5, 7)), amount])),
			);
		}
		return { plans, unconverted };
	}

	private async recurringActuals(
		userId: string,
		year: number,
		pastMonths: number[],
		omitted: Set<string>,
	) {
		const lastMonth = pastMonths.at(-1);
		if (!lastMonth) return new Map() as ActualsByRow;
		const base = (await this.settings.get(userId)).currency;
		return recurringActuals(this.db, this.fx, { userId, year, lastMonth, base }, omitted);
	}

	/** Net Money per Category per past month in Base, each day at its own rate. */
	private async actuals(
		userId: string,
		year: number,
		pastMonths: number[],
		omitted: Set<string>,
	): Promise<ActualsByCategory> {
		const actuals: ActualsByCategory = new Map();
		const last = pastMonths.at(-1);
		if (!last) return actuals;
		const base = (await this.settings.get(userId)).currency;
		const period = { start: `${year}-01-01`, end: monthEndOf(year, last) };
		const rows = await this.db
			.select({
				categoryId: countedCategoryId,
				date: transaction.date,
				currency: transaction.isoCurrencyCode,
				isTransfer,
				amount: sql<string>`sum(${transaction.amount})`,
			})
			.from(transaction)
			.where(
				and(
					eq(transaction.userId, userId),
					gte(transaction.date, period.start),
					lte(transaction.date, period.end),
				),
			)
			.groupBy(countedCategoryId, transaction.date, transaction.isoCurrencyCode, isTransfer);

		const rateInto = this.fx.ratesInto(base, period);
		for (const row of rows) {
			const rate = await rateInto(row.currency, row.date);
			if (rate === null) {
				omitted.add(row.currency);
				continue;
			}
			const month = Number(row.date.slice(5, 7));
			const byMonth = actuals.get(row.categoryId) ?? new Map();
			const entry = byMonth.get(month) ?? { net: 0, transferNet: 0 };
			const amount = Math.round(Number(row.amount) * rate);
			if (row.isTransfer) entry.transferNet += amount;
			else entry.net += amount;
			byMonth.set(month, entry);
			actuals.set(row.categoryId, byMonth);
		}
		return actuals;
	}
}

function fullRow(
	row: LineRow,
	plan: Map<number, number> | undefined,
	section: ForecastSectionDto,
	context: RowContext,
	year: number,
): ForecastRowFull {
	const unconverted = context.unconverted.get(row.id);
	const sparkline = MONTHS.map((month) => plan?.get(month) ?? 0);
	const cells: ForecastRowFull["cells"] = {};
	for (const month of MONTHS) {
		cells[month] = {
			plan: sparkline[month - 1] ?? 0,
			actual: context.pastMonths.includes(month) ? rowActual(row, section, context, month) : null,
		};
	}
	return {
		id: row.id,
		sectionId: row.sectionId,
		name: row.name,
		dayOfMonth: row.dayOfMonth,
		categoryId: row.categoryId,
		recurringItemId: recurringLinkOf(row),
		bankAccountId: row.bankAccountId,
		goalId: row.goalId,
		sortOrder: row.sortOrder,
		installments: installmentsOf(row),
		countedInDebt: context.countedInDebt.has(row.id),
		typicalMonthly: typicalOf(sparkline),
		unconverted: unconverted
			? {
					currency: unconverted.currency,
					typicalMonthly: typicalOf(
						MONTHS.map((month) => unconverted.byMonth.get(monthKey(year, month)) ?? 0),
					),
				}
			: null,
		sparkline,
		cells,
	};
}

/** PRD F12.9: the Recurring line's merchant wins over the Category; neither means no Actual. */
function rowActual(row: LineRow, section: ForecastSectionDto, context: RowContext, month: number) {
	if (recurringLinkOf(row)) {
		const net = context.byRecurring.get(row.id)?.get(month) ?? 0;
		return section.type === "revenue" ? Math.max(0, net) : Math.max(0, -net);
	}
	if (!row.categoryId) return null;
	return actualFor(section, context.byCategory.get(row.categoryId), month);
}

/**
 * Revenue reads income; expenses read spend; savings read money moved out (Transfers included,
 * since a deposit to savings is one). A Category that netted the other way reads as 0.
 */
function actualFor(
	section: ForecastSectionDto,
	byMonth: Map<number, { net: number; transferNet: number }> | undefined,
	month: number,
) {
	const entry = byMonth?.get(month);
	if (!entry) return 0;
	if (section.type === "revenue") return Math.max(0, entry.net);
	const spent = section.type === "savings" ? entry.net + entry.transferNet : entry.net;
	return Math.max(0, -spent);
}

/** The most common non-zero Plan amount; ties go to the larger. */
function typicalOf(amounts: number[]) {
	const counts = new Map<number, number>();
	for (const amount of amounts) {
		if (amount !== 0) counts.set(amount, (counts.get(amount) ?? 0) + 1);
	}
	let typical = 0;
	let best = 0;
	for (const [amount, count] of counts) {
		if (count > best || (count === best && amount > typical)) {
			typical = amount;
			best = count;
		}
	}
	return typical;
}

function totalsOf(rows: ForecastRowFull[]) {
	const totals: Record<number, number> = {};
	for (const month of MONTHS) {
		totals[month] = rows
			.filter((row) => !row.countedInDebt)
			.reduce((sum, row) => sum + (row.cells[month]?.plan ?? 0), 0);
	}
	return totals;
}
