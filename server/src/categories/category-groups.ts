import { BadRequestException } from "@nestjs/common";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { category } from "../db/schema/category";
import { transaction } from "../db/schema/transaction";
import { transactionRule } from "../db/schema/transaction-rule";
import { categoryNameForPlaid, SAVINGS_TRANSFER } from "./category-defaults";

type CategoryRow = typeof category.$inferSelect;

export type GroupFields = Pick<
	CategoryRow,
	"kind" | "isGroup" | "isArchived" | "startsOn" | "endsOn"
>;

/** A group is an expense Category that Transactions join on top of their own; only it has days. */
export function assertGroupFields(fields: GroupFields) {
	if (!fields.isGroup) {
		if (fields.isArchived || fields.startsOn || fields.endsOn) {
			throw new BadRequestException("Only a group can have dates or be archived");
		}
		return;
	}
	if (fields.kind !== "expense") {
		throw new BadRequestException("A group is always an expense");
	}
	if (Boolean(fields.startsOn) !== Boolean(fields.endsOn)) {
		throw new BadRequestException("Give the group both a start and an end date");
	}
	if (fields.startsOn && fields.endsOn && fields.startsOn > fields.endsOn) {
		throw new BadRequestException("The group ends before it starts");
	}
}

export function assertCanChangeGroup(existing: CategoryRow, isGroup: boolean) {
	if (existing.isGroup === isGroup) return;
	if (existing.isGroup) {
		throw new BadRequestException("A group cannot become a plain Category");
	}
	if (existing.isUncategorized || existing.name === SAVINGS_TRANSFER) {
		throw new BadRequestException(`${existing.name} cannot be a group`);
	}
}

/**
 * A Category that becomes a group stops being any Transaction's own Category: its Transactions
 * join the group and take the Category Plaid suggests, or Uncategorized. Its rules go, since a
 * rule can only pick a Category.
 */
export async function moveIntoGroup(db: PostgresJsDatabase, userId: string, groupId: string) {
	const others = await db
		.select({ id: category.id, name: category.name, isUncategorized: category.isUncategorized })
		.from(category)
		.where(and(eq(category.userId, userId), eq(category.isGroup, false)));
	const idByName = new Map(others.map((row) => [row.name, row.id]));
	const uncategorizedId = others.find((row) => row.isUncategorized)?.id;
	if (!uncategorizedId) {
		throw new Error("Uncategorized Category is missing");
	}
	const members = await db
		.select({
			id: transaction.id,
			primary: transaction.plaidPfcPrimary,
			detailed: transaction.plaidPfcDetailed,
		})
		.from(transaction)
		.where(and(eq(transaction.userId, userId), eq(transaction.categoryId, groupId)));
	const idsByCategory = new Map<string, string[]>();
	for (const member of members) {
		const name = categoryNameForPlaid(member.primary, member.detailed);
		const categoryId = (name && idByName.get(name)) || uncategorizedId;
		idsByCategory.set(categoryId, [...(idsByCategory.get(categoryId) ?? []), member.id]);
	}
	for (const [categoryId, ids] of idsByCategory) {
		await db
			.update(transaction)
			.set({
				categoryId,
				groupId: sql`coalesce(${transaction.groupId}, ${groupId}::uuid)`,
				categoryLocked: false,
				updatedAt: new Date(),
			})
			.where(and(eq(transaction.userId, userId), inArray(transaction.id, ids)));
	}
	await db
		.delete(transactionRule)
		.where(and(eq(transactionRule.userId, userId), eq(transactionRule.categoryId, groupId)));
}
