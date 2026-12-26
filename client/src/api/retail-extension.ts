const PAGE_SOURCE = "money-airport";
const EXTENSION_SOURCE = "money-airport-extension";
/** The extension answers from this browser, so silence for this long means it is not installed. */
const DETECT_TIMEOUT_MS = 1500;

type PageRequest =
	| { type: "accounts" }
	| { type: "open-connect" }
	| { type: "sync"; accountId: string; isOlder: boolean };

type ExtensionReply = {
	source: typeof EXTENSION_SOURCE;
	requestId: string;
	answer: unknown;
	/** The extension was updated or removed after this page loaded. */
	isLost: boolean;
};

/** A store account this browser syncs. */
export type ExtensionAccount = { id: string };

export type ExtensionSyncResult = {
	orders: number;
	applied: number;
	review: number;
	problem: "signed_out" | "blocked" | "other_account" | "failed" | "app_signed_out" | null;
	message: string | null;
};

/** The extension did not answer, so it is missing from this browser or needs a page reload. */
export class ExtensionUnavailable extends Error {
	constructor() {
		super("Reload this page to reach the Retail Sync extension");
	}
}

function ask<T>(message: PageRequest, timeoutMs?: number) {
	return new Promise<T>((resolve, reject) => {
		const requestId = crypto.randomUUID();
		const timer = timeoutMs ? window.setTimeout(giveUp, timeoutMs) : undefined;

		function stop() {
			window.clearTimeout(timer);
			window.removeEventListener("message", onMessage);
		}
		function giveUp() {
			stop();
			reject(new ExtensionUnavailable());
		}
		function onMessage(event: MessageEvent<ExtensionReply | null>) {
			const reply = event.data;
			const isReply =
				event.source === window &&
				reply?.source === EXTENSION_SOURCE &&
				reply.requestId === requestId;
			if (!isReply) return;
			if (reply.isLost) {
				giveUp();
				return;
			}
			stop();
			// The extension and this page ship from the same repository and share this shape.
			resolve(reply.answer as T);
		}

		window.addEventListener("message", onMessage);
		window.postMessage({ source: PAGE_SOURCE, requestId, message }, window.location.origin);
	});
}

/** The store accounts this browser syncs, or null when the extension is not here. */
export async function getExtensionAccounts() {
	try {
		return await ask<ExtensionAccount[]>({ type: "accounts" }, DETECT_TIMEOUT_MS);
	} catch (error) {
		if (error instanceof ExtensionUnavailable) return null;
		throw error;
	}
}

export function openExtensionConnect() {
	return ask<null>({ type: "open-connect" }, DETECT_TIMEOUT_MS);
}

/** Reads one store in the background. It can take minutes, so there is no time limit. */
export function syncWithExtension(accountId: string, isOlder: boolean) {
	return ask<ExtensionSyncResult>({ type: "sync", accountId, isOlder });
}
