import { index, integer, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { category } from "./category";
import { retailOrder } from "./retail-order";

/** One line of an Order. */
export const retailOrderItem = pgTable(
	"retail_order_item",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		orderId: uuid("order_id")
			.notNull()
			.references(() => retailOrder.id, { onDelete: "cascade" }),
		// Stable inside the order, so reading it again updates the same row.
		itemKey: text("item_key").notNull(),
		position: integer("position").notNull(),
		productId: text("product_id"),
		title: text("title").notNull(),
		department: text("department"),
		quantity: integer("quantity").notNull(),
		// Cents for the whole line, after item discounts.
		price: integer("price").notNull(),
		tax: integer("tax"),
		shipment: text("shipment"),
		categoryId: uuid("category_id").references(() => category.id, { onDelete: "set null" }),
		// user | department | ai
		categorySource: text("category_source"),
	},
	(table) => [
		index("retail_order_item_user_idx").on(table.userId),
		unique("retail_order_item_order_key").on(table.orderId, table.itemKey),
	],
);
