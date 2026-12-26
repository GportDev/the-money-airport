import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { householdPerson } from "./household-person";

/** A single-use link that lets one email join a household. `user_id` is the Owner. */
export const householdInvite = pgTable(
	"household_invite",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		personId: uuid("person_id")
			.notNull()
			.references(() => householdPerson.id, { onDelete: "cascade" }),
		/** Lower case. */
		email: text("email").notNull(),
		// SHA-256 of the token in the link. The token itself is never stored.
		tokenHash: text("token_hash").notNull().unique(),
		expiresAt: timestamp("expires_at").notNull(),
		acceptedAt: timestamp("accepted_at"),
		cancelledAt: timestamp("cancelled_at"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		index("household_invite_user_idx").on(table.userId),
		index("household_invite_email_idx").on(table.email),
		uniqueIndex("household_invite_open_person_idx")
			.on(table.personId)
			.where(sql`${table.acceptedAt} is null and ${table.cancelledAt} is null`),
	],
);
