import { and, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { transaction } from "../db/schema/transaction";

/** Sum of the child parts for each split parent among `ids`. */
export async function splitPartTotals(db: PostgresJsDatabase, userId: string, ids: string[]) {
	if (ids.length === 0) return new Map<string, number>();
	const rows = await db
		.select({
			parentId: transaction.splitParentId,
			total: sql<number>`sum(${transaction.amount})::int`,
		})
		.from(transaction)
		.where(and(eq(transaction.userId, userId), inArray(transaction.splitParentId, ids)))
		.groupBy(transaction.splitParentId);
	return new Map(rows.flatMap((row) => (row.parentId ? [[row.parentId, row.total]] : [])));
}
