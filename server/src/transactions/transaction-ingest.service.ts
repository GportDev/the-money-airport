import { Inject, Injectable } from "@nestjs/common";
import { and, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { CategoriesService } from "../categories/categories.service";
import { DATABASE } from "../db/db.module";
import { transaction } from "../db/schema/transaction";
import { normalizeTags, savingsIdOf } from "./category-tags";
import type { IncomingTransaction, ProviderChanges } from "./incoming-transaction";
import { splitPartTotals } from "./split-totals";
import { TransactionRulesService } from "./transaction-rules.service";

type Database = PostgresJsDatabase;
type Executor = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Row = typeof transaction.$inferSelect;
type Filing = { categoryId: string; tags: string[] };

export type IngestResult = { added: number; modified: number; removed: number };

/** Saves what a bank provider reports, whichever it is, and keeps the User's edits. */
@Injectable()
export class TransactionIngestService {
	constructor(
		@Inject(DATABASE) private readonly db: Database,
		private readonly categories: CategoriesService,
		private readonly rules: TransactionRulesService,
	) {}

	/**
	 * Saves all the changes or none. Order matters: added rows can take over pending rows that
	 * `removedIds` then names.
	 */
	async apply(userId: string, changes: ProviderChanges): Promise<IngestResult> {
		const { idColumn, incoming, removedIds } = changes;
		const fileUnder = await this.filing(userId);
		const stored = await this.storedRows(userId, changes);
		const splitTotals = await splitPartTotals(
			this.db,
			userId,
			[...stored.values()].map((row) => row.id),
		);
		const result: IngestResult = { added: 0, modified: 0, removed: 0 };
		await this.db.transaction(async (tx) => {
			for (const item of incoming) {
				// A posted row takes over its pending row in place, so the User's edits survive.
				const current =
					stored.get(item.providerId) ??
					(item.replacesId ? stored.get(item.replacesId) : undefined);
				const saved = current
					? await this.updateRow(tx, item, current, splitTotals.get(current.id), {
							idColumn,
							fileUnder,
						})
					: await this.insertRow(tx, userId, item, { idColumn, fileUnder });
				if (!saved) continue;
				stored.set(item.providerId, saved);
				result[current ? "modified" : "added"] += 1;
			}
			result.removed = await this.removeRows(tx, userId, idColumn, removedIds);
		});
		return result;
	}

	/** A Rule files a Transaction first, then the provider's own category, else Uncategorized. */
	private async filing(userId: string) {
		const lookup = await this.categories.lookup(userId);
		const ruleFor = await this.rules.matcher(userId);
		return (
			item: IncomingTransaction,
			shown: { name: string; merchantName: string | null },
		): Filing => {
			const named = item.categoryName && lookup.byName.get(item.categoryName.toLowerCase());
			const categoryId =
				ruleFor({ ...shown, amount: item.amount }) ?? (named || lookup.uncategorized).id;
			const isTransfer = item.isTransfer || lookup.byId.get(categoryId)?.kind === "transfer";
			const isSavings = categoryId === savingsIdOf(lookup);
			return { categoryId, tags: normalizeTags(isTransfer ? ["transfer"] : [], isSavings) };
		};
	}

	private async storedRows(userId: string, { idColumn, incoming }: ProviderChanges) {
		const ids = [
			...new Set(
				incoming.flatMap((item) =>
					item.replacesId ? [item.providerId, item.replacesId] : [item.providerId],
				),
			),
		];
		if (ids.length === 0) return new Map<string | null, Row>();
		const rows = await this.db
			.select()
			.from(transaction)
			.where(and(eq(transaction.userId, userId), inArray(transaction[idColumn], ids)));
		return new Map(rows.map((row) => [row[idColumn], row]));
	}

	private async updateRow(
		tx: Executor,
		item: IncomingTransaction,
		current: Row,
		childTotal: number | undefined,
		{ idColumn, fileUnder }: IngestContext,
	): Promise<Row> {
		const bankFields = {
			bankAccountId: item.bankAccountId,
			...shownFields(item, current),
			isoCurrencyCode: item.isoCurrencyCode,
			date: item.date,
			pending: item.pending,
			updatedAt: new Date(),
		};
		const filing = fileUnder(item, bankFields);
		// A split parent keeps only its own part; its child parts hold the rest.
		const values = {
			...item.columns,
			...bankFields,
			[idColumn]: item.providerId,
			amount: item.amount - (childTotal ?? 0),
			categoryId: current.categoryLocked ? current.categoryId : filing.categoryId,
			tags: tagsAfterSync(item, current, filing),
		};
		await tx.update(transaction).set(values).where(eq(transaction.id, current.id));
		if (childTotal !== undefined) {
			await tx
				.update(transaction)
				.set(bankFields)
				.where(
					and(eq(transaction.userId, current.userId), eq(transaction.splitParentId, current.id)),
				);
		}
		return { ...current, ...values };
	}

	private async insertRow(
		tx: Executor,
		userId: string,
		item: IncomingTransaction,
		{ idColumn, fileUnder }: IngestContext,
	) {
		const [created] = await tx
			.insert(transaction)
			.values({
				...item.columns,
				userId,
				bankAccountId: item.bankAccountId,
				[idColumn]: item.providerId,
				name: item.name,
				merchantName: item.merchantName,
				merchantLogoUrl: item.merchantLogoUrl,
				amount: item.amount,
				isoCurrencyCode: item.isoCurrencyCode,
				date: item.date,
				pending: item.pending,
				...fileUnder(item, item),
			})
			.onConflictDoNothing({ target: [transaction.userId, transaction[idColumn]] })
			.returning();
		return created ?? null;
	}

	private async removeRows(
		tx: Executor,
		userId: string,
		idColumn: ProviderChanges["idColumn"],
		removedIds: string[],
	) {
		if (removedIds.length === 0) return 0;
		const deleted = await tx
			.delete(transaction)
			.where(and(eq(transaction.userId, userId), inArray(transaction[idColumn], removedIds)))
			.returning({ id: transaction.id });
		return deleted.length;
	}
}

type IngestContext = {
	idColumn: ProviderChanges["idColumn"];
	fileUnder: (
		item: IncomingTransaction,
		shown: { name: string; merchantName: string | null },
	) => Filing;
};

/** The User's rename and merchant pick survive every sync. */
function shownFields(item: IncomingTransaction, current: Row) {
	const merchant = current.merchantLocked ? current : item;
	return {
		name: current.nameLocked ? current.name : item.name,
		merchantName: merchant.merchantName,
		merchantLogoUrl: merchant.merchantLogoUrl,
	};
}

function tagsAfterSync(item: IncomingTransaction, current: Row, filing: Filing) {
	if (current.tagsLocked || filing.tags.length === 0) return current.tags;
	if (current.categoryLocked && !item.isTransfer) return current.tags;
	// Pairing may have made it a savings Transfer.
	return item.isTransfer && current.tags.length > 0 ? current.tags : filing.tags;
}
