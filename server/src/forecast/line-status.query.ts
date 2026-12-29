import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { SAVINGS_TRANSFER } from "../categories/category-defaults";
import { category } from "../db/schema/category";
import { forecastRow, forecastSection } from "../db/schema/forecast";
import { planLinePayment } from "../db/schema/plan-line-payment";
import { transaction } from "../db/schema/transaction";
import type { FxService } from "../fx/fx.service";
import { occurrencesInYear } from "../recurring/schedule";
import { countedCategoryId } from "../transactions/counted-category";
import { addDays, lastDayOf, monthKey } from "./dates";
import {
	type CategoryTotals,
	type LineMonthStatus,
	lineStatuses,
	MATCH_DAYS,
	type StatusLine,
	type StatusTransaction,
} from "./line-status";
import { planAmounts } from "./plan-amounts";
import type { SectionType } from "./projection";
import { cadenceOf, isRecurringLine, type LineRow } from "./recurring-line";

export type PlanGroup = "income" | "savings" | "fixed" | "flexible" | "non_monthly";

export type PlanLineMonth = LineMonthStatus & {
	name: string;
	categoryId: string | null;
	group: PlanGroup;
	sectionType: SectionType;
	dayOfMonth: number | null;
	bankAccountId: string | null;
	isRecurring: boolean;
	cadence: string | null;
	planned: number;
	/** What the line plans in its own currency when that has no rate; `planned` is then 0. */
	unconverted: { amount: number; currency: string } | null;
	isMarkedPaid: boolean;
};

type CategoryRef = { kind: string; name: string; budgetGroup: string | null };
type LineWithGroup = { line: LineRow; sectionType: SectionType; category: CategoryRef | null };

const isTransfer = sql<boolean>`coalesce(${transaction.tags} && array['transfer','savings_transfer']::text[], false)`;

const GROUP_BY_SECTION: Record<SectionType, PlanGroup> = {
	revenue: "income",
	savings: "savings",
	fixed_expense: "fixed",
	variable_expense: "flexible",
};

/** A line's Budget group: its Category's, or its section's when it has none. */
export function planGroupOf(found: CategoryRef | null, sectionType: SectionType): PlanGroup {
	if (!found) return GROUP_BY_SECTION[sectionType];
	if (found.kind === "income") return "income";
	if (found.name === SAVINGS_TRANSFER || found.kind === "transfer") return "savings";
	const group = found.budgetGroup;
	return group === "fixed" || group === "non_monthly" ? group : "flexible";
}

type Input = { userId: string; base: string; month: string; today: string };

/** Every plan line with an amount (or a Mark paid) in `month`, with its status (CAP-98). */
export async function planLineMonth(
	db: PostgresJsDatabase,
	fx: FxService,
	input: Input,
): Promise<PlanLineMonth[]> {
	const year = Number(input.month.slice(0, 4));
	const monthNumber = Number(input.month.slice(5, 7));
	const lines = await linesWithGroup(db, input.userId);
	const { amounts, unconverted } = await planAmounts(db, fx, {
		userId: input.userId,
		base: input.base,
		fromYear: year,
		toYear: year,
		lines: lines.map(({ line }) => line),
	});
	const marked = await markedPaid(db, input.userId, year, monthNumber);
	const key = monthKey(year, monthNumber);
	const planned = (line: LineRow) => amounts.get(line.id)?.get(key) ?? 0;
	const unconvertedOf = (line: LineRow) => {
		const found = unconverted.get(line.id);
		const amount = found?.byMonth.get(key);
		return found && amount ? { amount, currency: found.currency } : null;
	};
	const inMonth = lines.filter(
		({ line }) => planned(line) > 0 || unconvertedOf(line) !== null || marked.has(line.id),
	);
	const transactions = await monthTransactions(db, fx, input);
	const statuses = lineStatuses({
		lines: inMonth.map(({ line, sectionType }) =>
			statusLine(line, sectionType, planned(line), input.month, marked.has(line.id)),
		),
		transactions,
		categoryTotals: totalsOf(transactions, input.month),
		month: input.month,
		today: input.today,
	});
	return inMonth.flatMap(({ line, sectionType, category: found }) => {
		const status = statuses.get(line.id);
		if (!status) return [];
		return [
			{
				...status,
				name: line.name,
				categoryId: line.categoryId,
				group: planGroupOf(found, sectionType),
				sectionType,
				dayOfMonth: line.dayOfMonth,
				bankAccountId: line.bankAccountId,
				isRecurring: isRecurringLine(line),
				cadence: isRecurringLine(line) ? line.cadence : null,
				planned: planned(line),
				unconverted: unconvertedOf(line),
				isMarkedPaid: marked.has(line.id),
			},
		];
	});
}

async function linesWithGroup(db: PostgresJsDatabase, userId: string): Promise<LineWithGroup[]> {
	const rows = await db
		.select({
			line: forecastRow,
			sectionType: forecastSection.type,
			kind: category.kind,
			categoryName: category.name,
			budgetGroup: category.budgetGroup,
		})
		.from(forecastRow)
		.innerJoin(forecastSection, eq(forecastSection.id, forecastRow.sectionId))
		.leftJoin(category, eq(category.id, forecastRow.categoryId))
		.where(eq(forecastRow.userId, userId))
		.orderBy(forecastRow.sortOrder, forecastRow.createdAt);
	return rows.map((row) => ({
		line: row.line,
		// Narrowed on write by the section controller's enum.
		sectionType: row.sectionType as SectionType,
		category:
			row.kind && row.categoryName
				? { kind: row.kind, name: row.categoryName, budgetGroup: row.budgetGroup }
				: null,
	}));
}

function statusLine(
	line: LineRow,
	sectionType: SectionType,
	planned: number,
	month: string,
	isMarkedPaid: boolean,
): StatusLine {
	return {
		id: line.id,
		categoryId: line.categoryId,
		planned,
		direction: sectionType === "revenue" ? 1 : -1,
		isSavings: sectionType === "savings",
		merchant: isRecurringLine(line) ? line.merchantName : null,
		bankAccountId: isRecurringLine(line) ? line.bankAccountId : null,
		dueDates: dueDatesOf(line, month),
		isMarkedPaid,
	};
}

/** Recurring lines: their scheduled dates; dated lines: their day, clamped to the month. */
export function dueDatesOf(line: LineRow, month: string) {
	if (isRecurringLine(line)) {
		return occurrencesInYear(line.nextDate, cadenceOf(line), Number(month.slice(0, 4))).filter(
			(date) => date.startsWith(month),
		);
	}
	if (line.dayOfMonth === null) return [];
	const day = Math.min(line.dayOfMonth, lastDayOf(month));
	return [`${month}-${String(day).padStart(2, "0")}`];
}

async function markedPaid(db: PostgresJsDatabase, userId: string, year: number, month: number) {
	const rows = await db
		.select({ lineId: planLinePayment.forecastRowId })
		.from(planLinePayment)
		.where(
			and(
				eq(planLinePayment.userId, userId),
				eq(planLinePayment.year, year),
				eq(planLinePayment.month, month),
			),
		);
	return new Set(rows.map((row) => row.lineId));
}

/** The month's Transactions, plus a week either side for bills paid early or late. */
async function monthTransactions(
	db: PostgresJsDatabase,
	fx: FxService,
	input: Input,
): Promise<StatusTransaction[]> {
	const from = addDays(`${input.month}-01`, -MATCH_DAYS);
	const through = addDays(`${input.month}-${lastDayOf(input.month)}`, MATCH_DAYS);
	const rows = await db
		.select({
			id: transaction.id,
			date: transaction.date,
			amount: transaction.amount,
			currency: transaction.isoCurrencyCode,
			merchant: sql<string>`coalesce(${transaction.merchantName}, ${transaction.name})`,
			bankAccountId: transaction.bankAccountId,
			categoryId: countedCategoryId,
			isTransfer,
		})
		.from(transaction)
		.where(
			and(
				eq(transaction.userId, input.userId),
				gte(transaction.date, from),
				lte(transaction.date, through),
			),
		);
	const rateInto = fx.ratesInto(input.base, { start: from, end: through });
	const converted: StatusTransaction[] = [];
	for (const row of rows) {
		const rate = await rateInto(row.currency, row.date);
		if (rate === null) continue;
		converted.push({ ...row, amount: Math.round(row.amount * rate) });
	}
	return converted;
}

function totalsOf(transactions: StatusTransaction[], month: string): CategoryTotals {
	const totals: CategoryTotals = new Map();
	for (const tx of transactions.filter((entry) => entry.date.startsWith(month))) {
		if (!tx.categoryId) continue;
		const entry = totals.get(tx.categoryId) ?? { net: 0, transferNet: 0 };
		if (tx.isTransfer) entry.transferNet += tx.amount;
		else entry.net += tx.amount;
		totals.set(tx.categoryId, entry);
	}
	return totals;
}
