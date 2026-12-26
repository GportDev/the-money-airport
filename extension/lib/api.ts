import { API_URL } from "./config";
import { SyncStop } from "./sync-stop";
import type { OrderBatch, RetailAccount, StoreId, SyncState } from "./types";

const REQUEST_TIMEOUT_MS = 90_000;
/** The API sleeps when idle and can take a minute to wake, so a failed call is tried again. */
const RETRY_DELAYS_MS = [3_000, 15_000, 40_000];

export type BatchResult = { orders: number; applied: number; review: number };

export class AccountGone extends Error {}

export const api = {
	accounts: () => request<RetailAccount[]>("GET", "/retail/accounts"),
	connect: (input: { store: StoreId; label: string; accountKey: string | null }) =>
		request<RetailAccount>("POST", "/retail/accounts", input),
	reportSync: (id: string, input: { state: SyncState; error?: string }) =>
		request<RetailAccount>("PUT", `/retail/accounts/${id}/sync-state`, input),
	sendOrders: (id: string, batch: OrderBatch) =>
		request<BatchResult>("POST", `/retail/accounts/${id}/orders`, batch),
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
	const response = await withRetries(() =>
		fetch(`${API_URL}${path}`, {
			method,
			credentials: "include",
			headers: body === undefined ? undefined : { "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		}),
	);
	if (response.status === 401) {
		throw new SyncStop("app_signed_out", "Sign in to Money Airport");
	}
	if (response.status === 404) {
		throw new AccountGone("This store account was disconnected");
	}
	if (!response.ok) {
		throw new SyncStop("failed", `Money Airport answered with an error (${response.status})`);
	}
	return ((await response.json()) as { data: T }).data;
}

async function withRetries(send: () => Promise<Response>) {
	for (const delay of RETRY_DELAYS_MS) {
		const response = await send().catch(() => null);
		if (response && response.status < 500) {
			return response;
		}
		await new Promise((resolve) => setTimeout(resolve, delay));
	}
	const last = await send().catch(() => null);
	if (!last) {
		throw new SyncStop("failed", "Money Airport could not be reached");
	}
	return last;
}
