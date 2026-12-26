import { index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";

/** One login at one store. Several accounts can belong to the same store. */
export const retailAccount = pgTable(
	"retail_account",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		// amazon | walmart | sams_club | home_depot | lowes
		store: text("store").notNull(),
		label: text("label").notNull(),
		// A hash the extension makes from the store's own account id. Null when the store shows none.
		accountKey: text("account_key"),
		// never | syncing | synced | sign_in | failed
		syncState: text("sync_state").notNull().default("never"),
		syncError: text("sync_error"),
		syncStateAt: timestamp("sync_state_at").defaultNow().notNull(),
		lastSyncedAt: timestamp("last_synced_at"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		index("retail_account_user_idx").on(table.userId),
		unique("retail_account_user_store_key").on(table.userId, table.store, table.accountKey),
	],
);
