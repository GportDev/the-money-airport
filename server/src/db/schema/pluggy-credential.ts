import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth";

/** The User's own Pluggy application. It reads only their own data, so it is never shared. */
export const pluggyCredential = pgTable("pluggy_credential", {
	userId: text("user_id")
		.primaryKey()
		.references(() => user.id, { onDelete: "cascade" }),
	clientId: text("client_id").notNull(),
	// Encrypted with crypto/token-crypto.ts.
	clientSecret: text("client_secret").notNull(),
	createdAt: timestamp("created_at").defaultNow().notNull(),
	updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
