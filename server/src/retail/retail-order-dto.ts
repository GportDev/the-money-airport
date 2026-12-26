import type { CategoryDto } from "../categories/categories.service";
import type { TransactionListItem } from "../transactions/transactions.types";
import type { ChargeContext, OrderWithItems } from "./charge-context.service";
import { isEdited, statusOf } from "./charge-status";
import type { ChargeDetail, ChargeStatus, ChargeSummary } from "./retail.types";

/** An order with several charges shows the one that needs the User most. */
const STATUS_ORDER: ChargeStatus[] = [
	"review",
	"waiting",
	"no_match",
	"by_you",
	"applied",
	"nothing",
];

export function orderStatus(order: OrderWithItems, contexts: ChargeContext[]) {
	const statuses = contexts.map((context) => statusOf(context).status);
	const isPaidOtherwise = order.paidOtherwise >= order.total;
	return (
		STATUS_ORDER.find((status) => statuses.includes(status)) ?? (isPaidOtherwise ? "nothing" : null)
	);
}

export function toChargeSummary(context: ChargeContext): ChargeSummary {
	const { charge } = context;
	return {
		id: charge.id,
		kind: charge.kind as ChargeSummary["kind"],
		amount: charge.amount,
		chargedOn: charge.chargedOn,
		cardLast4: charge.cardLast4,
		isStoreCredit: charge.method === "store_credit",
		...statusOf(context),
	};
}

export function toChargeDetail(
	context: ChargeContext,
	{
		transactions,
		byId,
	}: { transactions: Map<string, TransactionListItem>; byId: Map<string, CategoryDto> },
): ChargeDetail {
	const { charge, items, transaction, candidateIds, purchaseParts } = context;
	const isItemsKnown = charge.kind === "charge" || charge.covers !== "unknown";
	return {
		...toChargeSummary(context),
		itemIds: isItemsKnown ? (items ?? []).map(({ item }) => item.id) : [],
		transaction: transactions.get(transaction?.parent.id ?? "") ?? null,
		candidates: candidateIds.flatMap((id) => transactions.get(id) ?? []),
		parts: purchaseParts.map(({ row }) => {
			const category = byId.get(row.categoryId);
			return {
				id: row.id,
				amount: row.amount,
				category: category
					? {
							id: category.id,
							name: category.name,
							icon: category.icon,
							color: category.color,
						}
					: null,
			};
		}),
		isEdited: isEdited(context),
		canUndo: charge.state === "applied" && transaction !== null,
	};
}
