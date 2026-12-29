import { date, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Which days of a currency pair the rate source was asked for: every day from `coveredFrom` to the
 * day of `checkedAt`. A covered day without an `fx_rate` row is a weekend or holiday.
 */
export const fxPair = pgTable(
	"fx_pair",
	{
		fromCurrency: text("from_currency").notNull(),
		toCurrency: text("to_currency").notNull(),
		coveredFrom: date("covered_from").notNull(),
		checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
	},
	(table) => [primaryKey({ columns: [table.fromCurrency, table.toCurrency] })],
);
