import { date, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { retailAccount } from "./retail-account";

/** One purchase at a store. Amounts are cents in `currency`. */
export const retailOrder = pgTable(
	"retail_order",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		accountId: uuid("account_id")
			.notNull()
			.references(() => retailAccount.id, { onDelete: "cascade" }),
		orderNumber: text("order_number").notNull(),
		orderedOn: date("ordered_on").notNull(),
		currency: text("currency").notNull(),
		// Before gift cards and points.
		total: integer("total").notNull(),
		tax: integer("tax"),
		shipping: integer("shipping"),
		// Paid with a gift card, points, or store credit, so no bank charge exists for it.
		paidOtherwise: integer("paid_otherwise").notNull().default(0),
		url: text("url").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		index("retail_order_user_date_idx").on(table.userId, table.orderedOn.desc(), table.id.desc()),
		unique("retail_order_account_number").on(table.accountId, table.orderNumber),
	],
);
