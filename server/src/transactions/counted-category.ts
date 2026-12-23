import { sql } from "drizzle-orm";
import { transaction } from "../db/schema/transaction";

/** The Category a Transaction's Money counts under: its group's when it has one, else its own. */
export const countedCategoryId = sql<string>`coalesce(${transaction.groupId}, ${transaction.categoryId})`;
