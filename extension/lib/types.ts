export type StoreId = "amazon" | "walmart" | "sams_club";

export type OrderItem = {
	/** Stable inside the order: the same line keeps its key when the order is read again. */
	key: string;
	productId: string | null;
	title: string;
	department: string | null;
	quantity: number;
	/** Cents for the whole line, after item discounts. */
	price: number;
	tax: number | null;
	/** Which shipment holds the item; null when the store does not say. */
	shipment: string | null;
};

export type Order = {
	orderNumber: string;
	orderedOn: string;
	currency: string;
	/** Cents, before gift cards and points. */
	total: number;
	tax: number | null;
	shipping: number | null;
	/** Cents paid with a gift card, points, or store credit. */
	paidOtherwise: number;
	url: string;
	items: OrderItem[];
};

export type Charge = {
	key: string;
	kind: "charge" | "refund";
	method: "card" | "store_credit";
	/** Cents, always above 0. */
	amount: number;
	chargedOn: string;
	cardLast4: string | null;
	orderNumbers: string[];
	/** `order`: every item of its orders. `items`: only `itemKeys`. `unknown`: the server works it out. */
	covers: "order" | "items" | "unknown";
	itemKeys: string[];
};

export type OrderBatch = { orders: Order[]; charges: Charge[] };

/** What a reader script found on a store page. */
export type PageResult<T> =
	| { status: "ok"; data: T }
	/** The page is still drawing itself; read it again. */
	| { status: "loading" }
	| { status: "signed_out" }
	| { status: "blocked" }
	| { status: "unknown"; reason: string };

export type SyncProblem = "signed_out" | "blocked" | "other_account" | "failed" | "app_signed_out";

export type SyncState = "syncing" | "synced" | "sign_in" | "failed";

export type RetailAccount = {
	id: string;
	store: StoreId;
	label: string;
	syncState: SyncState | "never";
	syncError: string | null;
	lastSyncedAt: string | null;
};
