import { and, asc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { category } from "../db/schema/category";
import { forecastCell, forecastRow } from "../db/schema/forecast";
import type { BudgetDto } from "./budgets.types";

/**
 * Lines Budget copies month to month: not Recurring (cadence fills those), not installments, and
 * not an archived group's.
 */
const isCopyable = and(
	isNull(forecastRow.cadence),
	isNull(forecastRow.installmentCount),
	sql`not exists (select 1 from ${category} where ${category.id} = ${forecastRow.categoryId} and ${category.isArchived})`,
);
const monthIndexOf = sql<number>`${forecastCell.year} * 12 + ${forecastCell.month} - 1`;

export function yearMonthOf(monthStart: string) {
	return { year: Number(monthStart.slice(0, 4)), month: Number(monthStart.slice(5, 7)) };
}

function monthStartOfIndex(index: number) {
	const year = Math.floor(index / 12);
	return `${year}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

/** Every plan line that has a Category; Budget totals these by Category. */
export function categoryLines(db: PostgresJsDatabase, userId: string) {
	return db
		.select()
		.from(forecastRow)
		.where(and(eq(forecastRow.userId, userId), isNotNull(forecastRow.categoryId)))
		.orderBy(asc(forecastRow.sortOrder), asc(forecastRow.createdAt));
}

/**
 * A line that could be a Category's own: no day, no cadence, no installments. Budget writes the
 * part of a Category's plan its other lines don't cover on it.
 */
function isOwnLine(line: typeof forecastRow.$inferSelect) {
	return line.dayOfMonth === null && line.cadence === null && line.installmentCount === null;
}

/** Among one Category's lines, its own line: the one named after it with no day or cadence. */
export function ownLineOf<T extends typeof forecastRow.$inferSelect>(
	lines: T[],
	categoryName: string,
) {
	return lines.find((line) => isOwnLine(line) && line.name === categoryName);
}

/** Category id → the stored amount's cell id on its own line in this month. */
export async function ownCellIds(
	db: PostgresJsDatabase,
	ownLineByCategory: Map<string, string>,
	year: number,
	month: number,
) {
	const lineIds = [...ownLineByCategory.values()];
	if (lineIds.length === 0) return new Map<string, string>();
	const cells = await db
		.select({ id: forecastCell.id, lineId: forecastCell.forecastRowId })
		.from(forecastCell)
		.where(
			and(
				inArray(forecastCell.forecastRowId, lineIds),
				eq(forecastCell.year, year),
				eq(forecastCell.month, month),
			),
		);
	const categoryByLine = new Map(
		[...ownLineByCategory].map(([category, line]) => [line, category]),
	);
	return new Map(
		cells.flatMap((cell) => {
			const categoryId = categoryByLine.get(cell.lineId);
			return categoryId ? [[categoryId, cell.id] as const] : [];
		}),
	);
}

/** A Budget id is the cell on the Category's own line; returns it with its Category and month. */
export async function ownedCell(db: PostgresJsDatabase, userId: string, cellId: string) {
	const [found] = await db
		.select({
			id: forecastCell.id,
			year: forecastCell.year,
			month: forecastCell.month,
			categoryId: forecastRow.categoryId,
		})
		.from(forecastCell)
		.innerJoin(forecastRow, eq(forecastRow.id, forecastCell.forecastRowId))
		.where(
			and(
				eq(forecastCell.id, cellId),
				eq(forecastRow.userId, userId),
				isNotNull(forecastRow.categoryId),
			),
		)
		.limit(1);
	return found ?? null;
}

export async function hasCopyableAmounts(
	db: PostgresJsDatabase,
	userId: string,
	monthStart: string,
) {
	const { year, month } = yearMonthOf(monthStart);
	const [found] = await db
		.select({ id: forecastCell.id })
		.from(forecastCell)
		.innerJoin(forecastRow, eq(forecastRow.id, forecastCell.forecastRowId))
		.where(
			and(
				eq(forecastRow.userId, userId),
				isCopyable,
				eq(forecastCell.year, year),
				eq(forecastCell.month, month),
			),
		)
		.limit(1);
	return Boolean(found);
}

/** The latest month before `monthStart` with an amount on a copyable line, as `YYYY-MM-01`. */
export async function latestPlannedBefore(
	db: PostgresJsDatabase,
	userId: string,
	monthStart: string,
) {
	const { year, month } = yearMonthOf(monthStart);
	const [found] = await db
		.select({ index: sql<number | null>`max(${monthIndexOf})` })
		.from(forecastCell)
		.innerJoin(forecastRow, eq(forecastRow.id, forecastCell.forecastRowId))
		.where(
			and(eq(forecastRow.userId, userId), isCopyable, lt(monthIndexOf, year * 12 + month - 1)),
		);
	return found?.index == null ? null : monthStartOfIndex(Number(found.index));
}

/** Copies every copyable line's amount into lines with none in the target month. */
export async function copyAmounts(
	db: PostgresJsDatabase,
	userId: string,
	sourceMonth: string,
	targetMonth: string,
): Promise<BudgetDto[]> {
	const source = yearMonthOf(sourceMonth);
	const target = yearMonthOf(targetMonth);
	const cells = await db
		.select({
			lineId: forecastCell.forecastRowId,
			amount: forecastCell.amount,
			categoryId: forecastRow.categoryId,
		})
		.from(forecastCell)
		.innerJoin(forecastRow, eq(forecastRow.id, forecastCell.forecastRowId))
		.where(
			and(
				eq(forecastRow.userId, userId),
				isCopyable,
				eq(forecastCell.year, source.year),
				eq(forecastCell.month, source.month),
			),
		)
		.orderBy(asc(forecastRow.sortOrder), asc(forecastRow.createdAt));
	if (cells.length === 0) return [];
	const created = await db
		.insert(forecastCell)
		.values(cells.map((cell) => ({ forecastRowId: cell.lineId, ...target, amount: cell.amount })))
		.onConflictDoNothing()
		.returning();
	const categoryByLine = new Map(cells.map((cell) => [cell.lineId, cell.categoryId]));
	return created.flatMap((cell) => {
		const categoryId = categoryByLine.get(cell.forecastRowId);
		return categoryId ? [{ id: cell.id, categoryId, month: targetMonth, amount: cell.amount }] : [];
	});
}
