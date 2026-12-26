import type { TransactionListItem } from "../transactions/transactions.types";
import type { RetailStore } from "./stores";

export type SyncState = "never" | "syncing" | "synced" | "sign_in" | "failed";

export type RetailAccountDto = {
	id: string;
	store: RetailStore;
	label: string;
	syncState: SyncState;
	syncError: string | null;
	lastSyncedAt: string | null;
};

export type ChargeStatus = "applied" | "review" | "waiting" | "by_you" | "no_match" | "nothing";

/** What a charge in review, or a waiting refund, needs next. */
export type ChargeReason =
	| "pick_transaction"
	| "pick_items"
	| "pick_category"
	| "pick_part"
	| "ready"
	| "purchase";

export type CategorySource = "user" | "department" | "ai";

export type RetailCategory = { id: string; name: string; icon: string; color: string };

export type RetailItemDto = {
	id: string;
	title: string;
	department: string | null;
	quantity: number;
	/** Cents for the whole line, before tax. */
	price: number;
	tax: number | null;
	category: RetailCategory | null;
	categorySource: CategorySource | null;
};

export type ChargeSummary = {
	id: string;
	kind: "charge" | "refund";
	/** Cents, always above 0. */
	amount: number;
	chargedOn: string;
	cardLast4: string | null;
	isStoreCredit: boolean;
	status: ChargeStatus;
	reason: ChargeReason | null;
};

export type RetailOrderListItem = {
	id: string;
	account: { id: string; store: RetailStore; label: string };
	orderedOn: string;
	currency: string;
	total: number;
	itemCount: number;
	/** The first titles, for the row. */
	titles: string[];
	/** `nothing` for an order a gift card or points paid for; else null without charges. */
	status: ChargeStatus | null;
	charges: ChargeSummary[];
};

export type RefundPart = { id: string; amount: number; category: RetailCategory | null };

export type ChargeDetail = ChargeSummary & {
	/** The items it paid for, or gave back. Empty while that is unclear. */
	itemIds: string[];
	transaction: TransactionListItem | null;
	/** Transactions that fit, when several do. */
	candidates: TransactionListItem[];
	/** For a refund: the purchase's parts it can be linked to. */
	parts: RefundPart[];
	/** The User changed the Transaction after Retail Sync set it, so it is left alone. */
	isEdited: boolean;
	canUndo: boolean;
};

export type RetailOrderDetail = Omit<RetailOrderListItem, "charges"> & {
	orderNumber: string;
	url: string;
	tax: number | null;
	shipping: number | null;
	paidOtherwise: number;
	items: RetailItemDto[];
	charges: ChargeDetail[];
};

type PurchasedItem = {
	id: string;
	title: string;
	quantity: number;
	/** Its share of the charge, tax included. */
	amount: number;
};

/** What the Transaction drawer shows: the store order behind a purchase, by part. */
export type TransactionPurchase = {
	store: RetailStore;
	orders: { id: string; url: string; orderedOn: string }[];
	parts: {
		id: string;
		amount: number;
		category: RetailCategory | null;
		items: PurchasedItem[];
	}[];
	/** Items whose part is gone, because the User split the Transaction again by hand. */
	looseItems: PurchasedItem[];
};

export type ReceiveResult = { orders: number; applied: number; review: number };

export type AppliedPart = { transactionId: string; categoryId: string; amount: number };

type ReplacedPart = { categoryId: string; amount: number; notes: string | null };

/** A Transaction as it was before Retail Sync changed it. */
export type ReplacedTransaction = {
	categoryId: string;
	groupId: string | null;
	categoryLocked: boolean;
	tags: string[];
	amount: number;
	/** The other parts, when it was split by hand. */
	parts: ReplacedPart[];
	/** Refunds only: the expense it was linked to by hand. */
	refundOfId: string | null;
};
