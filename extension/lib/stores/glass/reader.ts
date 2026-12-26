import { storeOrigin } from "../../config";
import type { ReaderTab } from "../../reader-tab";
import { SyncStop } from "../../sync-stop";
import type { OrderBatch, StoreId } from "../../types";
import { BATCH_SIZE, type StoreReader, type SyncRequest } from "../store-reader";
import { glassCharges } from "./charges";
import { NEXT_BUTTON } from "./order-list";
import type { GlassListedOrder, GlassOrderList, GlassOrderPage } from "./types";

const MAX_LIST_PAGES = 100;

export function glassReader(store: StoreId): StoreReader {
	return {
		// These pages carry no account id, so `assertSameAccount` compares orders instead.
		identify: async (tab) => {
			await tab.goTo(listUrl(store));
			await tab.read<GlassOrderList>("/read-glass-list.js");
			return null;
		},
		sync: (request) => sync(store, request),
	};
}

async function sync(store: StoreId, request: SyncRequest) {
	const { tab, since, until, today, send } = request;
	const listed = await listOrders(store, tab, since);
	assertSameAccount(listed, request);
	let batch: OrderBatch = { orders: [], charges: [] };
	for (const entry of listed) {
		const isAlreadyStored = entry.orderedOn !== null && entry.orderedOn > until;
		if (isAlreadyStored || (entry.orderedOn !== null && entry.orderedOn < since)) {
			continue;
		}
		const url = orderUrl(store, entry);
		await tab.goTo(url);
		const page = await tab.read<GlassOrderPage>("/read-glass-order.js");
		const orderedOn = entry.orderedOn ?? page.order.orderedOn;
		if (!orderedOn) {
			throw new SyncStop("failed", "Could not find the date of an order");
		}
		if (orderedOn < since) {
			break;
		}
		if (orderedOn > until) {
			continue;
		}
		const order = { ...page.order, orderNumber: entry.orderNumber, orderedOn, url };
		batch.orders.push(order);
		batch.charges.push(...glassCharges(order, page, today));
		if (batch.orders.length === BATCH_SIZE) {
			await send(batch);
			batch = { orders: [], charges: [] };
		}
	}
	if (batch.orders.length > 0) {
		await send(batch);
	}
}

/** Goes through the list, newest first, until it is older than `since`. */
async function listOrders(store: StoreId, tab: ReaderTab, since: string) {
	const orders = new Map<string, GlassListedOrder>();
	await tab.goTo(listUrl(store));
	let page = await tab.read<GlassOrderList>("/read-glass-list.js");
	for (let count = 1; count < MAX_LIST_PAGES; count += 1) {
		for (const order of page.orders) {
			orders.set(order.orderNumber, order);
		}
		const isPastSince = page.orders.some((order) => order.lastSeenOn && order.lastSeenOn < since);
		if (!page.hasNext || isPastSince) {
			break;
		}
		await tab.click(NEXT_BUTTON);
		page = await tab.read<GlassOrderList>("/read-glass-list.js", (next) =>
			next.orders.some((order) => !orders.has(order.orderNumber)),
		);
	}
	return [...orders.values()];
}

function assertSameAccount(listed: GlassListedOrder[], { knownOrders, since }: SyncRequest) {
	const expected = knownOrders.filter((order) => order.orderedOn >= since);
	const numbers = new Set(listed.map((order) => order.orderNumber));
	if (expected.length > 0 && !expected.some((order) => numbers.has(order.orderNumber))) {
		throw new SyncStop("other_account", "This browser is signed in to another store account");
	}
}

function listUrl(store: StoreId) {
	return `${storeOrigin(store)}/orders`;
}

function orderUrl(store: StoreId, order: GlassListedOrder) {
	const query = order.isStorePurchase ? "?storePurchase=true" : "";
	return `${listUrl(store)}/${order.orderNumber}${query}`;
}
