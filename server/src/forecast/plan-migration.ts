import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { ownLineOf } from "../budgets/budget-lines";
import { bankAccount } from "../db/schema/bank-account";
import { budget } from "../db/schema/budget";
import { category } from "../db/schema/category";
import { forecastCell, forecastRow } from "../db/schema/forecast";
import { recurringItem } from "../db/schema/recurring-item";
import { userSettings } from "../db/schema/user-settings";
import { sectionTypeFor } from "./forecast-rows.service";
import { sectionIdFor } from "./forecast-sections.service";
import type { SectionType } from "./projection";
import { isRecurringLine, recurringMonthAmounts } from "./recurring-line";

type Db = PostgresJsDatabase;
type Item = typeof recurringItem.$inferSelect;
type CategoryRow = { id: string; name: string; kind: string; budgetGroup: string | null };

export type MigrationResult = { budgets: number; recurring: number };

/**
 * CAP-97: moves one User's Budget amounts and RecurringItems into plan lines. Each source row
 * records the line it moved into, so running it again changes nothing.
 */
export async function migratePlanLines(db: Db, userId: string): Promise<MigrationResult> {
	return db.transaction(async (tx) => {
		const categories = await tx
			.select({
				id: category.id,
				name: category.name,
				kind: category.kind,
				budgetGroup: category.budgetGroup,
			})
			.from(category)
			.where(eq(category.userId, userId));
		const categoryById = new Map(categories.map((row) => [row.id, row]));
		const budgets = await migrateBudgets(tx, userId, categoryById);
		const recurring = await migrateRecurring(tx, userId, categoryById);
		return { budgets, recurring };
	});
}

/** Budget (Category × month) → amounts on the Category's own line; Budget wins a clash. */
async function migrateBudgets(db: Db, userId: string, categoryById: Map<string, CategoryRow>) {
	const rows = await db
		.select()
		.from(budget)
		.where(and(eq(budget.userId, userId), isNull(budget.planLineId)))
		.orderBy(asc(budget.month));
	for (const row of rows) {
		const found = categoryById.get(row.categoryId);
		if (!found) continue;
		const lineId = await ownLineId(db, userId, found);
		await db
			.insert(forecastCell)
			.values({
				forecastRowId: lineId,
				year: Number(row.month.slice(0, 4)),
				month: Number(row.month.slice(5, 7)),
				amount: row.amount,
			})
			.onConflictDoUpdate({
				target: [forecastCell.forecastRowId, forecastCell.year, forecastCell.month],
				set: { amount: row.amount, updatedAt: new Date() },
			});
		await db.update(budget).set({ planLineId: lineId }).where(eq(budget.id, row.id));
	}
	return rows.length;
}

async function ownLineId(db: Db, userId: string, found: CategoryRow) {
	const lines = await db
		.select()
		.from(forecastRow)
		.where(and(eq(forecastRow.userId, userId), eq(forecastRow.categoryId, found.id)))
		.orderBy(asc(forecastRow.sortOrder), asc(forecastRow.createdAt));
	const own = ownLineOf(lines, found.name);
	if (own) return own.id;
	const [created] = await db
		.insert(forecastRow)
		.values({
			userId,
			sectionId: await sectionIdFor(db, userId, sectionTypeFor(found)),
			name: found.name,
			categoryId: found.id,
		})
		.returning({ id: forecastRow.id });
	if (!created) throw new Error("Could not create plan line");
	return created.id;
}

/**
 * RecurringItem → a Recurring line. A Forecast row already linked to the item becomes that line
 * (keeping its own Plan amounts except those the cadence would give anyway); other rows linked
 * to it link the line instead.
 */
async function migrateRecurring(db: Db, userId: string, categoryById: Map<string, CategoryRow>) {
	const items = await db
		.select()
		.from(recurringItem)
		.where(and(eq(recurringItem.userId, userId), isNull(recurringItem.planLineId)))
		.orderBy(asc(recurringItem.createdAt));
	if (items.length === 0) return 0;
	const base = await baseCurrency(db, userId);
	const currencies = await accountCurrencies(db, userId);
	for (const item of items) {
		const linked = await db
			.select()
			.from(forecastRow)
			.where(and(eq(forecastRow.userId, userId), eq(forecastRow.recurringItemId, item.id)))
			.orderBy(asc(forecastRow.sortOrder), asc(forecastRow.createdAt));
		const [target, ...others] = linked;
		const lineId = target
			? await mergeIntoRow(db, target, item, currencies.get(item.bankAccountId ?? "") ?? base, base)
			: await createLine(db, userId, item, sectionTypeOf(item, categoryById));
		if (others.length > 0) {
			await db
				.update(forecastRow)
				.set({ recurringLineId: lineId })
				.where(
					inArray(
						forecastRow.id,
						others.map((row) => row.id),
					),
				);
		}
		await db.update(recurringItem).set({ planLineId: lineId }).where(eq(recurringItem.id, item.id));
	}
	return items.length;
}

function recurringColumns(item: Item) {
	return {
		merchantName: item.merchantName,
		merchantLogoUrl: item.merchantLogoUrl,
		cadence: item.cadence,
		nextDate: item.nextDate,
		recurringAmount: item.amount,
		isActive: item.isActive,
		isManual: item.isManual,
		lastPaidOn: item.lastPaidOn,
	};
}

async function createLine(db: Db, userId: string, item: Item, type: SectionType) {
	const [created] = await db
		.insert(forecastRow)
		.values({
			userId,
			sectionId: await sectionIdFor(db, userId, type),
			name: item.merchantName,
			categoryId: item.categoryId,
			bankAccountId: item.bankAccountId,
			dayOfMonth: item.cadence === "weekly" ? null : Number(item.nextDate.slice(8, 10)),
			createdAt: item.createdAt,
			...recurringColumns(item),
		})
		.returning({ id: forecastRow.id });
	if (!created) throw new Error("Could not create Recurring line");
	return created.id;
}

async function mergeIntoRow(
	db: Db,
	target: typeof forecastRow.$inferSelect,
	item: Item,
	currency: string,
	base: string,
) {
	const [merged] = await db
		.update(forecastRow)
		.set({
			...recurringColumns(item),
			categoryId: target.categoryId ?? item.categoryId,
			bankAccountId: target.bankAccountId ?? item.bankAccountId,
			recurringItemId: null,
		})
		.where(eq(forecastRow.id, target.id))
		.returning();
	if (merged && isRecurringLine(merged) && currency === base) {
		await dropCadenceCells(db, merged);
	}
	return target.id;
}

/** Cells equal to what the cadence fills were seeded by Add from recurring, not edited. */
async function dropCadenceCells(db: Db, line: Parameters<typeof recurringMonthAmounts>[0]) {
	const cells = await db.select().from(forecastCell).where(eq(forecastCell.forecastRowId, line.id));
	const seeded = cells.filter(
		(cell) =>
			recurringMonthAmounts(line, cell.year, line.recurringAmount).get(cell.month) === cell.amount,
	);
	if (seeded.length === 0) return;
	await db.delete(forecastCell).where(
		inArray(
			forecastCell.id,
			seeded.map((cell) => cell.id),
		),
	);
}

function sectionTypeOf(item: Item, categoryById: Map<string, CategoryRow>): SectionType {
	const found = item.categoryId ? categoryById.get(item.categoryId) : undefined;
	return found ? sectionTypeFor(found) : "fixed_expense";
}

async function baseCurrency(db: Db, userId: string) {
	const [row] = await db
		.select({ currency: userSettings.currency })
		.from(userSettings)
		.where(eq(userSettings.userId, userId))
		.limit(1);
	return row?.currency ?? "USD";
}

async function accountCurrencies(db: Db, userId: string) {
	const rows = await db
		.select({ id: bankAccount.id, currency: bankAccount.isoCurrencyCode })
		.from(bankAccount)
		.where(eq(bankAccount.userId, userId));
	return new Map(rows.map((row) => [row.id, row.currency]));
}
