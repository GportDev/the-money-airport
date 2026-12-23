import { sql } from "drizzle-orm";
import {
	boolean,
	date,
	index,
	pgTable,
	text,
	timestamp,
	unique,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";

export const category = pgTable(
	"category",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		color: text("color").notNull().default("#6B7280"),
		icon: text("icon").notNull().default("🏷️"),
		kind: text("kind").notNull().default("expense"),
		budgetGroup: text("budget_group"),
		isDefault: boolean("is_default").notNull().default(false),
		isUncategorized: boolean("is_uncategorized").notNull().default(false),
		// A group: Transactions keep their own Category and join it through `transaction.group_id`.
		isGroup: boolean("is_group").notNull().default(false),
		// Groups only, e.g. a trip's days; both set or both null.
		startsOn: date("starts_on"),
		endsOn: date("ends_on"),
		// Groups only: hidden from pickers and from months it has nothing in.
		isArchived: boolean("is_archived").notNull().default(false),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		index("category_user_id_idx").on(table.userId),
		unique("category_user_name").on(table.userId, table.name),
		uniqueIndex("category_one_uncategorized")
			.on(table.userId)
			.where(sql`${table.isUncategorized} = true`),
	],
);
