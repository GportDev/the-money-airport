import { accountsStore, type LocalAccount } from "./accounts-store";
import { AccountGone, api, type BatchResult } from "./api";
import { daysBefore, todayIso } from "./parse";
import { ReaderTab } from "./reader-tab";
import { STORE_READERS } from "./stores/readers";
import type { KnownOrder } from "./stores/store-reader";
import { SyncStop } from "./sync-stop";
import type { OrderBatch, StoreId, SyncProblem, SyncState } from "./types";

const FIRST_SYNC_DAYS = 90;
const LOOK_BACK_DAYS = 30;
const OLDER_SYNC_DAYS = 365;
const KNOWN_ORDERS_KEPT = 50;

export type SyncResult = BatchResult & { problem: SyncProblem | null; message: string | null };

const EMPTY_RESULT: SyncResult = { orders: 0, applied: 0, review: 0, problem: null, message: null };

/** Store pages are read one account at a time, so two syncs never overlap. */
let queue: Promise<unknown> = Promise.resolve();

function inTurn<T>(task: () => Promise<T>): Promise<T> {
	const result = queue.then(task, task);
	queue = result.catch(() => undefined);
	return result;
}

export function syncAccount(id: string, options: { isOlder: boolean }): Promise<SyncResult> {
	return inTurn(async () => {
		const account = await accountsStore.find(id);
		return account ? runSync(account, options.isOlder) : EMPTY_RESULT;
	});
}

/** Finds out which account the browser is signed in to, then adds it to Money Airport. */
export function connectAccount(input: { store: StoreId; label: string; reconnectId?: string }) {
	return inTurn(async () => {
		const accountKey = await identify(input.store);
		const existing = input.reconnectId
			? (await api.accounts()).find((account) => account.id === input.reconnectId)
			: undefined;
		const account =
			existing ?? (await api.connect({ store: input.store, label: input.label, accountKey }));
		if (!(await accountsStore.find(account.id))) {
			await accountsStore.save({
				id: account.id,
				store: account.store,
				label: account.label,
				accountKey,
				syncedFrom: null,
				lastSyncedOn: null,
				lastTriedAt: null,
				problem: null,
				knownOrders: [],
			});
		}
		await api.reportSync(account.id, { state: "syncing" });
		return account.id;
	});
}

async function identify(store: StoreId) {
	const today = todayIso();
	const tab = await ReaderTab.open({ since: today, today });
	try {
		return await STORE_READERS[store].identify(tab);
	} finally {
		await tab.close();
	}
}

async function runSync(account: LocalAccount, isOlder: boolean): Promise<SyncResult> {
	const range = rangeOf(account, isOlder);
	const totals = { orders: 0, applied: 0, review: 0 };
	const read: KnownOrder[] = [];
	await accountsStore.update(account.id, { lastTriedAt: Date.now() });
	try {
		await api.reportSync(account.id, { state: "syncing" });
		await readStore(account, range, async (batch) => {
			const result = await api.sendOrders(account.id, batch);
			totals.orders += result.orders;
			totals.applied += result.applied;
			totals.review += result.review;
			read.push(...batch.orders.map(({ orderNumber, orderedOn }) => ({ orderNumber, orderedOn })));
		});
		await api.reportSync(account.id, { state: "synced" });
		await accountsStore.update(account.id, {
			problem: null,
			syncedFrom: earliest(account.syncedFrom, range.since),
			lastSyncedOn: isOlder ? account.lastSyncedOn : range.today,
			knownOrders: newestKnown([...read, ...account.knownOrders]),
		});
		return { ...totals, problem: null, message: null };
	} catch (error) {
		return { ...totals, ...(await recordProblem(account.id, error)) };
	}
}

async function readStore(
	account: LocalAccount,
	range: ReturnType<typeof rangeOf>,
	send: (batch: OrderBatch) => Promise<void>,
) {
	const tab = await ReaderTab.open({ since: range.since, today: range.today });
	try {
		await STORE_READERS[account.store].sync({
			...range,
			tab,
			accountKey: account.accountKey,
			knownOrders: account.knownOrders,
			send,
		});
	} finally {
		await tab.close();
	}
}

async function recordProblem(id: string, error: unknown) {
	if (error instanceof AccountGone) {
		await accountsStore.remove(id);
		return { problem: "failed", message: error.message } as const;
	}
	const stop =
		error instanceof SyncStop ? error : new SyncStop("failed", "The sync stopped unexpectedly");
	await accountsStore.update(id, { problem: stop.problem });
	if (stop.problem !== "app_signed_out") {
		await api
			.reportSync(id, { state: stateFor(stop.problem), error: stop.message })
			// The sync already failed; its own message matters more than this one.
			.catch(() => undefined);
	}
	return { problem: stop.problem, message: stop.message };
}

function stateFor(problem: SyncProblem): SyncState {
	return problem === "signed_out" || problem === "blocked" ? "sign_in" : "failed";
}

/** Normal syncs look back far enough to see late refunds and at least one order already known. */
function rangeOf(account: LocalAccount, isOlder: boolean) {
	const today = todayIso();
	if (isOlder && account.syncedFrom) {
		const since = daysBefore(account.syncedFrom, OLDER_SYNC_DAYS);
		return { since, until: account.syncedFrom, today };
	}
	if (!account.lastSyncedOn) {
		return { since: daysBefore(today, FIRST_SYNC_DAYS), until: today, today };
	}
	const lookBack = daysBefore(account.lastSyncedOn, LOOK_BACK_DAYS);
	const newestKnown = account.knownOrders[0]?.orderedOn;
	return { since: earliest(newestKnown ?? null, lookBack), until: today, today };
}

function earliest(date: string | null, other: string) {
	return date && date < other ? date : other;
}

function newestKnown(orders: KnownOrder[]) {
	const byNumber = new Map(orders.map((order) => [order.orderNumber, order]));
	return [...byNumber.values()]
		.sort((a, b) => b.orderedOn.localeCompare(a.orderedOn))
		.slice(0, KNOWN_ORDERS_KEPT);
}
