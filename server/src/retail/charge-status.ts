import { addDays, todayIso } from "../forecast/dates";
import type { ChargeContext, TransactionRow } from "./charge-context.service";
import type { ChargeReason, ChargeStatus } from "./retail.types";

const NO_MATCH_AFTER_DAYS = 14;

export type StatusOf = { status: ChargeStatus; reason: ChargeReason | null };

export function statusOf(context: ChargeContext): StatusOf {
	const { charge } = context;
	if (charge.method === "store_credit") {
		return { status: "nothing", reason: null };
	}
	if (!context.transaction) {
		return unmatchedStatus(context);
	}
	if (charge.state === "applied") {
		return { status: "applied", reason: null };
	}
	if (charge.state === "open" && isSetByHand(context)) {
		return { status: "by_you", reason: null };
	}
	return charge.kind === "refund" ? refundStatus(context) : purchaseStatus(context);
}

function unmatchedStatus({ charge, candidateIds }: ChargeContext): StatusOf {
	if (candidateIds.length > 0) {
		return { status: "review", reason: "pick_transaction" };
	}
	const isOverdue = addDays(charge.chargedOn, NO_MATCH_AFTER_DAYS) < todayIso();
	return { status: isOverdue ? "no_match" : "waiting", reason: null };
}

function purchaseStatus({ items }: ChargeContext): StatusOf {
	if (!items) {
		return { status: "review", reason: "pick_items" };
	}
	const isMissingCategory = items.some(({ item, share }) => share > 0 && !item.categoryId);
	return { status: "review", reason: isMissingCategory ? "pick_category" : "ready" };
}

function refundStatus(context: ChargeContext): StatusOf {
	if (context.purchaseParts.length === 0) {
		return { status: "waiting", reason: "purchase" };
	}
	return { status: "review", reason: refundedPart(context) ? "ready" : "pick_part" };
}

/** True when the User gave the Transaction its Category, split, or refund link. */
export function isSetByHand({ transaction }: ChargeContext) {
	if (!transaction) {
		return false;
	}
	const { parent, children } = transaction;
	return parent.categoryLocked || children.length > 0 || parent.refundOfId !== null;
}

/**
 * The one part a refund pays back: the part with the returned items, or, when the store does not
 * say what came back, the purchase itself if it has a single Category.
 */
export function refundedPart({ charge, items, purchaseParts }: ChargeContext) {
	const returned = charge.covers === "unknown" ? null : items;
	const holding = returned
		? purchaseParts.filter((part) => returned.some(({ item }) => part.itemIds.includes(item.id)))
		: purchaseParts;
	const categories = new Set(holding.map((part) => part.row.categoryId));
	if (categories.size !== 1) {
		return null;
	}
	const isEnough = (row: TransactionRow) => Math.abs(row.amount) >= charge.amount;
	return (holding.find((part) => isEnough(part.row)) ?? holding[0])?.row ?? null;
}

/** True when the User changed the Transaction after Retail Sync set it. */
export function isEdited({ charge, transaction }: ChargeContext) {
	if (charge.state !== "applied" || !transaction) {
		return false;
	}
	const applied = charge.appliedParts ?? [];
	if (charge.kind === "refund") {
		const [link] = applied;
		return (
			transaction.parent.refundOfId !== link?.transactionId ||
			transaction.parent.categoryId !== link?.categoryId
		);
	}
	const rows = [transaction.parent, ...transaction.children];
	return (
		rows.length !== applied.length ||
		!applied.every((part) =>
			rows.some(
				(row) =>
					row.id === part.transactionId &&
					row.categoryId === part.categoryId &&
					row.amount === part.amount,
			),
		)
	);
}
