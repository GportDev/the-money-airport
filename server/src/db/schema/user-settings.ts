import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";

export const userSettings = pgTable("user_settings", {
	id: uuid("id").primaryKey().defaultRandom(),
	userId: text("user_id")
		.notNull()
		.unique()
		.references(() => user.id, { onDelete: "cascade" }),
	currency: text("currency").notNull().default("USD"),
	dashboardWidgets: jsonb("dashboard_widgets"),
	budgetCopyForward: boolean("budget_copy_forward").notNull().default(false),
	// Base cents; the lowest Operating cash the plan allows on any day.
	safetyBuffer: integer("safety_buffer").notNull().default(15000),
	// Other Operating cash currencies' Safety buffers, native cents by ISO code; missing = 0.
	safetyBuffers: jsonb("safety_buffers").$type<Record<string, number>>().notNull().default({}),
	// Remittance cost to other currencies: a fixed fee in Base cents plus a percent in bps.
	remittanceFixedFee: integer("remittance_fixed_fee").notNull().default(0),
	remittanceFeeBps: integer("remittance_fee_bps").notNull().default(0),
	// 1-31; null = last day of the month.
	paybackDay: integer("payback_day"),
	// avalanche | snowball | custom
	debtStrategy: text("debt_strategy").notNull().default("avalanche"),
	createdAt: timestamp("created_at").defaultNow().notNull(),
	updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
