import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";

/** Someone Transactions can be marked to. `user_id` is the Owner of the books. */
export const householdPerson = pgTable(
	"household_person",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		// The login this person signs in with: the Owner's own, or a Member's. Null = no login.
		loginUserId: text("login_user_id").references(() => user.id, { onDelete: "set null" }),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		uniqueIndex("household_person_user_name_idx").on(table.userId, sql`lower(${table.name})`),
		unique("household_person_user_login").on(table.userId, table.loginUserId),
		// A login is a Member of one household at most. Its own person in its own books stays, so
		// those rows are left out of the check.
		uniqueIndex("household_person_member_login_idx")
			.on(table.loginUserId)
			.where(sql`${table.loginUserId} <> ${table.userId}`),
	],
);
