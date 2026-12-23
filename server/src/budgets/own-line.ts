import { and, asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { forecastRow } from "../db/schema/forecast";
import { sectionTypeFor } from "../forecast/forecast-rows.service";
import { sectionIdFor } from "../forecast/forecast-sections.service";
import { ownLineOf } from "./budget-lines";

type CategoryRef = { id: string; name: string; kind: string; budgetGroup: string | null };

/**
 * A Category's own line is found by its name, so it is renamed with the Category; otherwise its
 * amount would read as another line's and block a lower plan.
 */
export async function moveOwnLine(
	db: PostgresJsDatabase,
	userId: string,
	before: CategoryRef,
	after: CategoryRef,
) {
	const own = await ownLine(db, userId, before);
	if (!own) return;
	const isRegrouped = before.kind !== after.kind || before.budgetGroup !== after.budgetGroup;
	await db
		.update(forecastRow)
		.set({
			name: after.name,
			sectionId: isRegrouped
				? await sectionIdFor(db, userId, sectionTypeFor(after))
				: own.sectionId,
		})
		.where(and(eq(forecastRow.id, own.id), eq(forecastRow.userId, userId)));
}

/** The own line is only the Category's budget, so it goes with the Category. */
export async function deleteOwnLine(db: PostgresJsDatabase, userId: string, found: CategoryRef) {
	const own = await ownLine(db, userId, found);
	if (!own) return;
	await db
		.delete(forecastRow)
		.where(and(eq(forecastRow.id, own.id), eq(forecastRow.userId, userId)));
}

async function ownLine(db: PostgresJsDatabase, userId: string, found: CategoryRef) {
	const lines = await db
		.select()
		.from(forecastRow)
		.where(and(eq(forecastRow.userId, userId), eq(forecastRow.categoryId, found.id)))
		.orderBy(asc(forecastRow.sortOrder), asc(forecastRow.createdAt));
	return ownLineOf(lines, found.name);
}
