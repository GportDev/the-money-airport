import type { Order } from "../../types";

/** Walmart and Sam's Club share one order site, called Glass inside its own pages. */
export type GlassListedOrder = {
	orderNumber: string;
	/** Null when the card shows only a delivery status. */
	orderedOn: string | null;
	/** Any date on the card. An order is never newer than its delivery. */
	lastSeenOn: string | null;
	isStorePurchase: boolean;
};

export type GlassOrderList = { orders: GlassListedOrder[]; hasNext: boolean };

export type GlassTender = {
	cardLast4: string | null;
	isStoreCredit: boolean;
	/** Null when the page names the card but not how much it paid. */
	amount: number | null;
};

export type GlassOrderPage = {
	order: Omit<Order, "orderedOn" | "url"> & { orderedOn: string | null };
	deliveredOn: string | null;
	tip: number;
	refund: number;
	returnedKeys: string[];
	tenders: GlassTender[];
};
