import { and, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { transaction } from "../db/schema/transaction";
import { type CategoryLookup, tagsAfterRecategorize } from "./category-tags";
import type { SplitPartInput } from "./transactions.types";

type Tx = Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];
type TransactionRow = typeof transaction.$inferSelect;
type Part = SplitPartInput & { id: string };

/**
 * Turns a Transaction into `parts`, one per Category, reusing the rows it already has. A part that
 * stays keeps its notes and refunds; one that goes away hands its refunds to the parent.
 */
export async function writeSplitParts(
	tx: Tx,
	rows: { parent: TransactionRow; children: TransactionRow[] },
	parts: SplitPartInput[],
	lookup: CategoryLookup,
): Promise<Part[]> {
	const { parent, children } = rows;
	const { kept, fresh, unused } = assignRows(parent, children, parts);
	await foldInto(
		tx,
		parent,
		unused.map((row) => row.id),
	);
	for (const { row, part } of kept) {
		await tx
			.update(transaction)
			.set({
				categoryId: part.categoryId,
				tags: tagsAfterRecategorize(lookup, row.categoryId, part.categoryId, row.tags),
				amount: part.amount,
				categoryLocked: true,
				updatedAt: new Date(),
			})
			.where(and(eq(transaction.userId, parent.userId), eq(transaction.id, row.id)));
	}
	const now = Date.now();
	const inserted =
		fresh.length === 0
			? []
			: await tx
					.insert(transaction)
					.values(fresh.map((part, index) => childRow(parent, part, new Date(now + index))))
					.returning({ id: transaction.id, categoryId: transaction.categoryId });
	const idByCategory = new Map([
		...kept.map(({ row, part }) => [part.categoryId, row.id] as const),
		...inserted.map((row) => [row.categoryId, row.id] as const),
	]);
	return parts.flatMap((part) => {
		const id = idByCategory.get(part.categoryId);
		return id ? [{ ...part, id }] : [];
	});
}

/** Deletes parts of `parent`. Refunds that paid them back point to the parent from then on. */
export async function foldInto(tx: Tx, parent: TransactionRow, partIds: string[]) {
	if (partIds.length === 0) {
		return;
	}
	await tx
		.update(transaction)
		.set({ refundOfId: parent.id })
		.where(and(eq(transaction.userId, parent.userId), inArray(transaction.refundOfId, partIds)));
	await tx
		.delete(transaction)
		.where(and(eq(transaction.userId, parent.userId), inArray(transaction.id, partIds)));
}

/** Rows keep the part with their own Category. The parent always takes one, as it can't go away. */
function assignRows(parent: TransactionRow, children: TransactionRow[], parts: SplitPartInput[]) {
	const free = [...children];
	const takeFor = (part: SplitPartInput) => {
		const index = free.findIndex((row) => row.categoryId === part.categoryId);
		return index < 0 ? undefined : free.splice(index, 1)[0];
	};
	const parentPart =
		parts.find((part) => part.categoryId === parent.categoryId) ??
		parts.find((part) => !children.some((row) => row.categoryId === part.categoryId)) ??
		parts[0];
	const kept: { row: TransactionRow; part: SplitPartInput }[] = [];
	const unmatched: SplitPartInput[] = [];
	for (const part of parts) {
		const row = part === parentPart ? parent : takeFor(part);
		if (row) {
			kept.push({ row, part });
		} else {
			unmatched.push(part);
		}
	}
	const reused = unmatched.splice(0, free.length);
	for (const part of reused) {
		const row = free.shift();
		if (row) {
			kept.push({ row, part });
		}
	}
	return { kept, fresh: unmatched, unused: free };
}

/** A child part copies what the feed shows; Plaid ids and categories stay on the parent. */
export function childRow(parent: TransactionRow, part: SplitPartInput, createdAt: Date) {
	return {
		userId: parent.userId,
		bankAccountId: parent.bankAccountId,
		categoryId: part.categoryId,
		groupId: parent.groupId,
		splitParentId: parent.id,
		name: parent.name,
		merchantName: parent.merchantName,
		merchantLogoUrl: parent.merchantLogoUrl,
		amount: part.amount,
		isoCurrencyCode: parent.isoCurrencyCode,
		date: parent.date,
		pending: parent.pending,
		tags: parent.tags,
		tagsLocked: parent.tagsLocked,
		nameLocked: parent.nameLocked,
		merchantLocked: parent.merchantLocked,
		categoryLocked: true,
		// Parts are listed by `createdAt`, so each one gets its own instant in the order given.
		createdAt,
	};
}
