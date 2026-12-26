import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { CategoriesService } from "../categories/categories.service";
import { DATABASE } from "../db/db.module";
import { retailCharge } from "../db/schema/retail-charge";
import { retailChargeItem } from "../db/schema/retail-charge-item";
import { transaction } from "../db/schema/transaction";
import { childRow, foldInto, writeSplitParts } from "../transactions/split-parts";
import type { ChargeContext, ItemRow, TransactionRow } from "./charge-context.service";
import { assertUnclaimed, lockCharge, lockTransaction, type Tx } from "./charge-locks";
import { partsOf } from "./charge-shares";
import { isEdited, isSetByHand } from "./charge-status";
import { RefundLinksService } from "./refund-links.service";
import type { ReplacedTransaction } from "./retail.types";

type Shares = NonNullable<ChargeContext["items"]>;

const MAX_PARTS = 50;

/** Splits a purchase's Transaction by what was bought, and puts it back. */
@Injectable()
export class PurchasePartsService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly categories: CategoriesService,
		private readonly refunds: RefundLinksService,
	) {}

	/** `replace` lets the User's own click override a Category or split made by hand. */
	async apply(
		userId: string,
		context: ChargeContext,
		input: { transactionId: string; items: Shares; replace: boolean },
	) {
		const parts = signedParts(input.items);
		const lookup = await this.categories.lookup(userId);
		await this.db.transaction(async (tx) => {
			await lockCharge(tx, userId, context.charge.id, "applied");
			const rows = await lockTransaction(tx, userId, input.transactionId);
			await assertUnclaimed(tx, userId, context.charge.id, rows.parent.id);
			if (!input.replace && isSetByHand({ ...context, transaction: rows })) {
				throw new ConflictException("You already categorized this Transaction");
			}
			const written = await writeSplitParts(tx, rows, parts, lookup);
			await tx.insert(retailChargeItem).values(
				input.items.map(({ item, share }) => ({
					userId,
					chargeId: context.charge.id,
					itemId: item.id,
					amount: share,
					partId: partIdOf(item, written, rows.parent.id),
				})),
			);
			await tx
				.update(retailCharge)
				.set({
					transactionId: rows.parent.id,
					state: "applied",
					covers: "items",
					itemKeys: input.items.map(({ item }) => item.itemKey),
					replaced: snapshotOf(rows),
					appliedParts: toAppliedParts(written),
					updatedAt: new Date(),
				})
				.where(and(eq(retailCharge.userId, userId), eq(retailCharge.id, context.charge.id)));
		});
	}

	/** Regroups an applied purchase after an item changed Category. Shares stay as they were. */
	async recalculate(userId: string, context: ChargeContext) {
		const { charge, items, transaction: rows } = context;
		const isReady = items?.every(({ item, share }) => share === 0 || item.categoryId);
		if (!rows || !items || !isReady || isEdited(context)) {
			return;
		}
		const parts = signedParts(items);
		const lookup = await this.categories.lookup(userId);
		const refunds = await this.refunds.linkedTo(userId, context);
		await this.db.transaction(async (tx) => {
			await lockTransaction(tx, userId, rows.parent.id);
			const written = await writeSplitParts(tx, rows, parts, lookup);
			for (const { item } of items) {
				await tx
					.update(retailChargeItem)
					.set({ partId: partIdOf(item, written, rows.parent.id) })
					.where(
						and(eq(retailChargeItem.chargeId, charge.id), eq(retailChargeItem.itemId, item.id)),
					);
			}
			await tx
				.update(retailCharge)
				.set({ appliedParts: toAppliedParts(written), updatedAt: new Date() })
				.where(and(eq(retailCharge.userId, userId), eq(retailCharge.id, charge.id)));
		});
		await this.refunds.follow(
			userId,
			refunds.map((refund) => refund.charge.id),
		);
	}

	/** Puts the Transaction back as it was before Retail Sync, a hand-made split included. */
	async undo(userId: string, context: ChargeContext) {
		const { charge } = context;
		const lookup = await this.categories.lookup(userId);
		const refunds = await this.refunds.linkedTo(userId, context);
		await this.db.transaction(async (tx) => {
			await lockCharge(tx, userId, charge.id, "undone");
			for (const refund of refunds) {
				await this.refunds.release(tx, userId, refund, "open");
			}
			const rows = await lockTransaction(tx, userId, charge.transactionId ?? "");
			await restore(tx, rows, charge.replaced, lookup);
			await tx.delete(retailChargeItem).where(eq(retailChargeItem.chargeId, charge.id));
			await tx
				.update(retailCharge)
				.set({ state: "undone", replaced: null, appliedParts: null, updatedAt: new Date() })
				.where(and(eq(retailCharge.userId, userId), eq(retailCharge.id, charge.id)));
		});
	}
}

function signedParts(items: Shares) {
	const parts = partsOf(
		items.flatMap(({ item, share }) =>
			item.categoryId ? [{ categoryId: item.categoryId, amount: share }] : [],
		),
	);
	if (parts.length > MAX_PARTS) {
		throw new BadRequestException(`A Transaction can have up to ${MAX_PARTS} parts`);
	}
	return parts.map((part) => ({ ...part, amount: -part.amount }));
}

function toAppliedParts(parts: { id: string; categoryId: string; amount: number }[]) {
	return parts.map(({ id, categoryId, amount }) => ({ transactionId: id, categoryId, amount }));
}

/** A free item sits with its Category's part, or the parent when there is none. */
function partIdOf(item: ItemRow, parts: { id: string; categoryId: string }[], parentId: string) {
	return parts.find((part) => part.categoryId === item.categoryId)?.id ?? parentId;
}

function snapshotOf({ parent, children }: { parent: TransactionRow; children: TransactionRow[] }) {
	return {
		categoryId: parent.categoryId,
		groupId: parent.groupId,
		categoryLocked: parent.categoryLocked,
		tags: parent.tags,
		amount: parent.amount,
		parts: children.map(({ categoryId, amount, notes }) => ({ categoryId, amount, notes })),
		refundOfId: parent.refundOfId,
	} satisfies ReplacedTransaction;
}

async function restore(
	tx: Tx,
	{ parent, children }: { parent: TransactionRow; children: TransactionRow[] },
	replaced: ReplacedTransaction | null,
	lookup: Awaited<ReturnType<CategoriesService["lookup"]>>,
) {
	await foldInto(
		tx,
		parent,
		children.map((row) => row.id),
	);
	const total = [parent, ...children].reduce((sum, row) => sum + row.amount, 0);
	const before = replaced?.parts ?? [];
	const existing = (id: string | undefined) =>
		id && lookup.byId.has(id) ? id : lookup.uncategorized.id;
	await tx
		.update(transaction)
		.set({
			categoryId: existing(replaced?.categoryId),
			categoryLocked: replaced?.categoryLocked ?? false,
			tags: replaced?.tags ?? [],
			amount: total - before.reduce((sum, part) => sum + part.amount, 0),
			updatedAt: new Date(),
		})
		.where(and(eq(transaction.userId, parent.userId), eq(transaction.id, parent.id)));
	if (before.length > 0) {
		const now = Date.now();
		await tx.insert(transaction).values(
			before.map((part, index) => ({
				...childRow(
					parent,
					{ categoryId: existing(part.categoryId), amount: part.amount },
					new Date(now + index),
				),
				notes: part.notes,
			})),
		);
	}
}
