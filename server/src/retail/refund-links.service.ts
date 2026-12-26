import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { and, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { CategoriesService } from "../categories/categories.service";
import { DATABASE } from "../db/db.module";
import { retailCharge } from "../db/schema/retail-charge";
import { transaction } from "../db/schema/transaction";
import {
	type ChargeContext,
	ChargeContextService,
	type TransactionRow,
} from "./charge-context.service";
import { assertUnclaimed, lockCharge, lockTransaction, type Tx } from "./charge-locks";
import { isEdited, isSetByHand, refundedPart } from "./charge-status";
import type { ReplacedTransaction } from "./retail.types";

/** Links a store refund to the part of the purchase that holds what came back. */
@Injectable()
export class RefundLinksService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly contexts: ChargeContextService,
		private readonly categories: CategoriesService,
	) {}

	/** The refund takes the part's Category, so the two net out in Budget and Reports. */
	async link(
		userId: string,
		context: ChargeContext,
		input: { transactionId: string; part: TransactionRow; replace: boolean },
	) {
		const { charge } = context;
		await this.db.transaction(async (tx) => {
			await lockCharge(tx, userId, charge.id, "applied");
			const rows = await lockTransaction(tx, userId, input.transactionId);
			await assertUnclaimed(tx, userId, charge.id, rows.parent.id);
			if (!input.replace && isSetByHand({ ...context, transaction: rows })) {
				throw new ConflictException("You already categorized this Transaction");
			}
			if (rows.children.length > 0) {
				throw new BadRequestException("Undo the split of this refund first");
			}
			await tx
				.update(retailCharge)
				.set({
					transactionId: rows.parent.id,
					state: "applied",
					replaced: beforeLink(rows.parent),
					updatedAt: new Date(),
				})
				.where(and(eq(retailCharge.userId, userId), eq(retailCharge.id, charge.id)));
			await pointAt(tx, { chargeId: charge.id, refund: rows.parent, part: input.part });
		});
	}

	async undo(userId: string, context: ChargeContext) {
		await this.db.transaction(async (tx) => {
			await lockCharge(tx, userId, context.charge.id, "undone");
			await this.release(tx, userId, context, "undone");
		});
	}

	/** Refunds linked to this purchase, except the ones the User changed since. */
	async linkedTo(userId: string, purchase: ChargeContext) {
		const partIds = new Set(
			[purchase.transaction?.parent, ...(purchase.transaction?.children ?? [])].map(
				(row) => row?.id,
			),
		);
		const charges = await this.contexts.chargesOf(userId, purchase.orders);
		const refunds = charges.filter((row) => row.kind === "refund" && row.state === "applied");
		return (await this.contexts.load(userId, refunds)).filter(
			(refund) =>
				partIds.has(refund.transaction?.parent.refundOfId ?? undefined) && !isEdited(refund),
		);
	}

	/** After a recalculation, each refund goes to the part its returned items are in now. */
	async follow(userId: string, chargeIds: string[]) {
		if (chargeIds.length === 0) {
			return;
		}
		const charges = await this.contexts.charges(userId, inArray(retailCharge.id, chargeIds));
		for (const context of await this.contexts.load(userId, charges)) {
			const refund = context.transaction?.parent;
			const part =
				refundedPart(context) ??
				context.purchaseParts.find(({ row }) => row.id === refund?.refundOfId)?.row;
			if (refund && part) {
				await this.db.transaction((tx) =>
					pointAt(tx, { chargeId: context.charge.id, refund, part }),
				);
			}
		}
	}

	/** Takes the link off. An `open` refund waits for its purchase; an `undone` one stays off. */
	async release(tx: Tx, userId: string, context: ChargeContext, state: "open" | "undone") {
		const { charge, transaction: rows } = context;
		const lookup = await this.categories.lookup(userId);
		const before = charge.replaced;
		if (rows && before) {
			await tx
				.update(transaction)
				.set({
					refundOfId: before.refundOfId,
					categoryId: lookup.byId.has(before.categoryId)
						? before.categoryId
						: lookup.uncategorized.id,
					groupId: before.groupId,
					categoryLocked: before.categoryLocked,
					updatedAt: new Date(),
				})
				.where(and(eq(transaction.userId, userId), eq(transaction.id, rows.parent.id)));
		}
		await tx
			.update(retailCharge)
			.set({ state, replaced: null, appliedParts: null, updatedAt: new Date() })
			.where(and(eq(retailCharge.userId, userId), eq(retailCharge.id, charge.id)));
	}
}

async function pointAt(
	tx: Tx,
	{ chargeId, refund, part }: { chargeId: string; refund: TransactionRow; part: TransactionRow },
) {
	const { userId } = refund;
	await tx
		.update(transaction)
		.set({
			refundOfId: part.id,
			categoryId: part.categoryId,
			groupId: part.groupId,
			categoryLocked: true,
			updatedAt: new Date(),
		})
		.where(and(eq(transaction.userId, userId), eq(transaction.id, refund.id)));
	await tx
		.update(retailCharge)
		.set({
			appliedParts: [
				{ transactionId: part.id, categoryId: part.categoryId, amount: refund.amount },
			],
			updatedAt: new Date(),
		})
		.where(and(eq(retailCharge.userId, userId), eq(retailCharge.id, chargeId)));
}

function beforeLink(refund: TransactionRow): ReplacedTransaction {
	return {
		categoryId: refund.categoryId,
		groupId: refund.groupId,
		categoryLocked: refund.categoryLocked,
		tags: refund.tags,
		amount: refund.amount,
		parts: [],
		refundOfId: refund.refundOfId,
	};
}
