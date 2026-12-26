import { index, integer, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { retailCharge } from "./retail-charge";
import { retailOrderItem } from "./retail-order-item";
import { transaction } from "./transaction";

/** An item's share of an applied charge. A part is the sum of its items' shares. */
export const retailChargeItem = pgTable(
	"retail_charge_item",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		chargeId: uuid("charge_id")
			.notNull()
			.references(() => retailCharge.id, { onDelete: "cascade" }),
		itemId: uuid("item_id")
			.notNull()
			.references(() => retailOrderItem.id, { onDelete: "cascade" }),
		// Cents of the charge, tax and shipping included.
		amount: integer("amount").notNull(),
		// The part that holds the item. Null for a free item, or once the part is gone.
		partId: uuid("part_id").references(() => transaction.id, { onDelete: "set null" }),
	},
	(table) => [
		index("retail_charge_item_part_idx").on(table.partId),
		unique("retail_charge_item_charge_item").on(table.chargeId, table.itemId),
	],
);
