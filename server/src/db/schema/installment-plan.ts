import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { bankAccount } from "./bank-account";
import { transaction } from "./transaction";

/** A card purchase the bank bills in monthly installments ("Deck 5/24"). */
export const installmentPlan = pgTable(
	"installment_plan",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		transactionId: uuid("transaction_id")
			.notNull()
			.references(() => transaction.id, { onDelete: "cascade" }),
		bankAccountId: uuid("bank_account_id")
			.notNull()
			.references(() => bankAccount.id, { onDelete: "cascade" }),
		count: integer("count").notNull(),
		// YYYY-MM of the Statement close that bills installment 1.
		firstMonth: text("first_month").notNull(),
		// Native cents per installment, positive; the last one absorbs rounding.
		installmentAmount: integer("installment_amount").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		uniqueIndex("installment_plan_transaction_idx").on(table.transactionId),
		index("installment_plan_account_idx").on(table.userId, table.bankAccountId),
	],
);
