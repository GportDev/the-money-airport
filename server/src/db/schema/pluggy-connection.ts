import { date, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";

/** One Brazilian bank the User authorized in Pluggy Passport. */
export const pluggyConnection = pgTable(
	"pluggy_connection",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		pluggyItemId: text("pluggy_item_id").notNull(),
		// Typed by the User: Pluggy calls every Passport connection "MeuPluggy".
		institutionName: text("institution_name").notNull(),
		// active | disconnected
		status: text("status").notNull().default("active"),
		// Pluggy's error code from the last refresh; null once one succeeds.
		errorCode: text("error_code"),
		// When Pluggy itself last read the bank, which it does about once a day.
		bankReadAt: timestamp("bank_read_at"),
		// When the app last asked Pluggy, whether it worked or not.
		checkedAt: timestamp("checked_at"),
		// The day the bank's authorization ends; null when Pluggy does not know it.
		accessEndsOn: date("access_ends_on"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		index("pluggy_connection_user_id_idx").on(table.userId),
		unique("pluggy_connection_user_item").on(table.userId, table.pluggyItemId),
	],
);
