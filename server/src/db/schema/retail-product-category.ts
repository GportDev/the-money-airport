import { pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { category } from "./category";

/** The Category a product gets the next time it is bought. */
export const retailProductCategory = pgTable(
	"retail_product_category",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		store: text("store").notNull(),
		// The store's product id, or the title for a product without one.
		productKey: text("product_key").notNull(),
		// Null when AI answered "unsure", so the product is not sent again.
		categoryId: uuid("category_id").references(() => category.id, { onDelete: "cascade" }),
		// user | ai
		source: text("source").notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		unique("retail_product_category_product").on(table.userId, table.store, table.productKey),
	],
);
