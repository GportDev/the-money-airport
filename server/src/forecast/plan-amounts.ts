import { and, eq, gte, inArray, lte } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { bankAccount } from "../db/schema/bank-account";
import { forecastCell } from "../db/schema/forecast";
import type { FxService } from "../fx/fx.service";
import { monthKey } from "./dates";
import { isRecurringLine, type LineRow, recurringMonthAmounts } from "./recurring-line";

/** Plan line id → `YYYY-MM` → Base cents. */
type LineAmounts = Map<string, Map<string, number>>;

/** `YYYY-MM` → cents of a line's own currency, which has no rate into Base. */
export type UnconvertedLine = { currency: string; byMonth: Map<string, number> };

export type PlanAmounts = {
	amounts: LineAmounts;
	/** Plan line id → the months left out of `amounts` for lack of a rate. */
	unconverted: Map<string, UnconvertedLine>;
};

type Input = { userId: string; base: string; fromYear: number; toYear: number; lines: LineRow[] };

/**
 * Every plan line's amount per month in `fromYear`..`toYear`. A stored amount wins; a Recurring
 * line fills the other months from its cadence at today's rate into Base, or lands in
 * `unconverted` when there is none.
 */
export async function planAmounts(
	db: PostgresJsDatabase,
	fx: FxService,
	input: Input,
): Promise<PlanAmounts> {
	const amounts: LineAmounts = new Map();
	const unconverted = new Map<string, UnconvertedLine>();
	if (input.lines.length === 0) return { amounts, unconverted };
	const cells = await db
		.select()
		.from(forecastCell)
		.where(
			and(
				inArray(
					forecastCell.forecastRowId,
					input.lines.map((line) => line.id),
				),
				gte(forecastCell.year, input.fromYear),
				lte(forecastCell.year, input.toYear),
			),
		);
	for (const cell of cells) {
		byLine(amounts, cell.forecastRowId).set(monthKey(cell.year, cell.month), cell.amount);
	}
	const currencies = await accountCurrencies(db, input.userId);
	for (const line of input.lines.filter(isRecurringLine)) {
		const currency = (line.bankAccountId && currencies.get(line.bankAccountId)) || input.base;
		const converted = await fx.convert(line.recurringAmount, currency, input.base);
		const stored = byLine(amounts, line.id);
		const months = converted === null ? new Map<string, number>() : stored;
		for (let year = input.fromYear; year <= input.toYear; year += 1) {
			for (const [month, cents] of recurringMonthAmounts(
				line,
				year,
				converted ?? line.recurringAmount,
			)) {
				const key = monthKey(year, month);
				if (!stored.has(key)) months.set(key, cents);
			}
		}
		if (converted === null && months.size > 0) {
			unconverted.set(line.id, { currency, byMonth: months });
		}
	}
	return { amounts, unconverted };
}

function byLine(amounts: LineAmounts, lineId: string) {
	const existing = amounts.get(lineId);
	if (existing) return existing;
	const created = new Map<string, number>();
	amounts.set(lineId, created);
	return created;
}

async function accountCurrencies(db: PostgresJsDatabase, userId: string) {
	const rows = await db
		.select({ id: bankAccount.id, currency: bankAccount.isoCurrencyCode })
		.from(bankAccount)
		.where(eq(bankAccount.userId, userId));
	return new Map(rows.map((row) => [row.id, row.currency]));
}
