import type { ReaderTab } from "../reader-tab";
import type { OrderBatch } from "../types";

export type KnownOrder = { orderNumber: string; orderedOn: string };

export type SyncRequest = {
	tab: ReaderTab;
	since: string;
	/** Orders after this date are already stored. Today for a normal sync. */
	until: string;
	today: string;
	/** The account the User connected. Null until the store has told us. */
	accountKey: string | null;
	/** Orders already read from this account, newest first. */
	knownOrders: KnownOrder[];
	send: (batch: OrderBatch) => Promise<void>;
};

export type StoreReader = {
	/** An opaque id of the signed-in account, or null when the store's pages do not have one. */
	identify: (tab: ReaderTab) => Promise<string | null>;
	sync: (request: SyncRequest) => Promise<void>;
};

/** Orders sent together. A sync that stops keeps the batches already sent. */
export const BATCH_SIZE = 10;
