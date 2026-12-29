import { and, eq, gte, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { forecastRow } from "../db/schema/forecast";
import { transaction } from "../db/schema/transaction";
import type { FxService } from "../fx/fx.service";
import { monthEndOf } from "./dates";

/** Plan line id → month → net Base cents of its Recurring line's merchant. */
export type ActualsByRow = Map<string, Map<number, number>>;

/**
 * PRD F12.9: a Recurring line, or a line linked to one, reads its Actuals from Transactions with that
 * merchant (and BankAccount, when the line has one), Transfers included, so a card payment counts.
 * Adds to `omitted` each currency with no rate on a Transaction's date.
 */
export async function recurringActuals(
	db: PostgresJsDatabase,
	fx: FxService,
	input: { userId: string; year: number; lastMonth: number; base: string },
	omitted: Set<string>,
): Promise<ActualsByRow> {
	const { userId, year, lastMonth, base } = input;
	const source = alias(forecastRow, "source");
	const period = { start: `${year}-01-01`, end: monthEndOf(year, lastMonth) };
	const rows = await db
		.select({
			rowId: forecastRow.id,
			date: transaction.date,
			currency: transaction.isoCurrencyCode,
			amount: sql<string>`sum(${transaction.amount})`,
		})
		.from(forecastRow)
		.innerJoin(
			source,
			and(
				sql`${source.id} = coalesce(${forecastRow.recurringLineId}, ${forecastRow.id})`,
				sql`${source.merchantName} is not null`,
				sql`${source.cadence} is not null`,
			),
		)
		.innerJoin(
			transaction,
			and(
				eq(transaction.userId, userId),
				sql`lower(coalesce(${transaction.merchantName}, ${transaction.name})) = lower(${source.merchantName})`,
				sql`(${source.bankAccountId} is null or ${transaction.bankAccountId} = ${source.bankAccountId})`,
				gte(transaction.date, period.start),
				lte(transaction.date, period.end),
			),
		)
		.where(eq(forecastRow.userId, userId))
		.groupBy(forecastRow.id, transaction.date, transaction.isoCurrencyCode);

	const actuals: ActualsByRow = new Map();
	const rateInto = fx.ratesInto(base, period);
	for (const row of rows) {
		const rate = await rateInto(row.currency, row.date);
		if (rate === null) {
			omitted.add(row.currency);
			continue;
		}
		const month = Number(row.date.slice(5, 7));
		const byMonth = actuals.get(row.rowId) ?? new Map<number, number>();
		byMonth.set(month, (byMonth.get(month) ?? 0) + Math.round(Number(row.amount) * rate));
		actuals.set(row.rowId, byMonth);
	}
	return actuals;
}
