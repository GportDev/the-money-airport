import type { LocalAccount } from "./accounts-store";
import type { StoreId, SyncProblem } from "./types";

/** Messages the extension's own pages and its content script send to the background. */
export type BackgroundMessage =
	| { type: "accounts" }
	| { type: "open-connect" }
	| { type: "connect"; store: StoreId; label: string; reconnectId?: string }
	| { type: "sync"; accountId: string; isOlder: boolean };

export type ConnectedAccount = Pick<LocalAccount, "id" | "store" | "label" | "problem">;

export type ConnectResult =
	| { ok: true; accountId: string }
	| { ok: false; problem: SyncProblem; message: string };

/** What the Money Airport page and the content script say to each other. */
export const PAGE_SOURCE = "money-airport";
export const EXTENSION_SOURCE = "money-airport-extension";

export type PageMessage = {
	source: typeof PAGE_SOURCE;
	requestId: string;
	message: Exclude<BackgroundMessage, { type: "connect" }>;
};
