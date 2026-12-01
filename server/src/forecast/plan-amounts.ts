import { and, eq, gte, inArray, lte } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { bankAccount } from "../db/schema/bank-account";
import { forecastCell } from "../db/schema/forecast";
import type { FxService } from "../fx/fx.service";
import { monthKey } from "./dates";
import { isRecurringLine, type LineRow, recurringMonthAmounts } from "./recurring-line";

/** Plan line id → `YYYY-MM` → Base cents. */
export type PlanAmounts = Map<string, Map<string, number>>;

type Input = { userId: string; base: string; fromYear: number; toYear: number; lines: LineRow[] };

/**
 * Every plan line's amount per month in `fromYear`..`toYear`. A stored amount wins; a Recurring
 * line fills the other months from its cadence at today's rate into Base.
 */
export async function planAmounts(
	db: PostgresJsDatabase,
	fx: FxService,
	input: Input,
): Promise<PlanAmounts> {
	const amounts: PlanAmounts = new Map();
	if (input.lines.length === 0) return amounts;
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
		const amount =
			(await fx.convert(line.recurringAmount, currency, input.base)) ?? line.recurringAmount;
		const months = byLine(amounts, line.id);
		for (let year = input.fromYear; year <= input.toYear; year += 1) {
			for (const [month, cents] of recurringMonthAmounts(line, year, amount)) {
				const key = monthKey(year, month);
				if (!months.has(key)) months.set(key, cents);
			}
		}
	}
	return amounts;
}

function byLine(amounts: PlanAmounts, lineId: string) {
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
