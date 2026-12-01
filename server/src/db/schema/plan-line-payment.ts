import { date, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { forecastRow } from "./forecast";

/** Mark paid: a plan line's month paid without a Transaction (cash bills, CAP-98). */
export const planLinePayment = pgTable(
	"plan_line_payment",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		forecastRowId: uuid("forecast_row_id")
			.notNull()
			.references(() => forecastRow.id, { onDelete: "cascade" }),
		year: integer("year").notNull(),
		month: integer("month").notNull(),
		paidOn: date("paid_on").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		uniqueIndex("plan_line_payment_row_month_idx").on(table.forecastRowId, table.year, table.month),
	],
);
