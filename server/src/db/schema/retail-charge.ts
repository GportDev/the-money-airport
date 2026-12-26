import {
	date,
	index,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
	unique,
	uuid,
} from "drizzle-orm/pg-core";
import type { AppliedPart, ReplacedTransaction } from "../../retail/retail.types";
import { user } from "./auth";
import { retailAccount } from "./retail-account";
import { transaction } from "./transaction";

/** Money a store took or gave back once. It is what reaches the bank as a Transaction. */
export const retailCharge = pgTable(
	"retail_charge",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		accountId: uuid("account_id")
			.notNull()
			.references(() => retailAccount.id, { onDelete: "cascade" }),
		chargeKey: text("charge_key").notNull(),
		// charge | refund
		kind: text("kind").notNull(),
		// card | store_credit
		method: text("method").notNull(),
		// Cents, always above 0.
		amount: integer("amount").notNull(),
		currency: text("currency").notNull(),
		chargedOn: date("charged_on").notNull(),
		cardLast4: text("card_last4"),
		orderNumbers: text("order_numbers").array().notNull(),
		// order | items | unknown: which items it paid for, as far as the store says.
		covers: text("covers").notNull(),
		itemKeys: text("item_keys").array().notNull().default([]),
		// The matched Transaction: for a split, the row that keeps the first part.
		transactionId: uuid("transaction_id").references(() => transaction.id, {
			onDelete: "set null",
		}),
		// open | applied | undone. An undone charge never applies on its own again.
		state: text("state").notNull().default("open"),
		// What Undo puts back.
		replaced: jsonb("replaced").$type<ReplacedTransaction>(),
		// The parts as Retail Sync left them. A difference means the User edited one since.
		appliedParts: jsonb("applied_parts").$type<AppliedPart[]>(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		index("retail_charge_user_state_idx").on(table.userId, table.state),
		index("retail_charge_transaction_idx").on(table.transactionId),
		unique("retail_charge_account_key").on(table.accountId, table.chargeKey),
	],
);
