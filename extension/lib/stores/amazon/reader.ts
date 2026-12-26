import { storeOrigin } from "../../config";
import { daysBefore } from "../../parse";
import type { ReaderTab } from "../../reader-tab";
import { SyncStop } from "../../sync-stop";
import type { Order } from "../../types";
import { BATCH_SIZE, type StoreReader, type SyncRequest } from "../store-reader";
import { chargesOf } from "./charges";
import type { AmazonOrderPage } from "./order";
import type { AmazonListedOrder, AmazonOrderList, AmazonPayments } from "./types";

const PAYMENTS_PATH = "/cpe/yourpayments/transactions";
const RECENT_DAYS = 90;

export const amazonReader: StoreReader = { identify, sync };

async function identify(tab: ReaderTab) {
	await tab.goTo(url(PAYMENTS_PATH));
	return accountKeyOf(await tab.read<string>("/read-amazon-account.js"));
}

async function sync(request: SyncRequest) {
	const { tab, send } = request;
	await tab.goTo(url(PAYMENTS_PATH));
	const { customerId, payments } = await tab.read<AmazonPayments>("/read-amazon-payments.js");
	if (request.accountKey && request.accountKey !== (await accountKeyOf(customerId))) {
		throw new SyncStop("other_account", "This browser is signed in to another Amazon account");
	}
	const listed = await listOrders(request);
	const paths = pathsToRead(listed, payments, request);
	const read = new Set<string>();
	const returnedKeys = new Map<string, string[]>();
	let orders: Order[] = [];

	const flush = async () => {
		const batch = new Set(orders.map((order) => order.orderNumber));
		if (batch.size > 0) {
			await send({ orders, charges: chargesOf(payments, read, batch, returnedKeys) });
		}
		orders = [];
	};
	const listedNumbers = new Set(listed.map((order) => order.orderNumber));
	for (const [orderNumber, path] of paths) {
		await tab.goTo(new URL(path, url("/")).href);
		const page = await readOrderPage(tab, { canSkip: !listedNumbers.has(orderNumber) });
		if (page) {
			orders.push({ ...page.order, url: url(detailPath(page.order.orderNumber)) });
			read.add(page.order.orderNumber);
			returnedKeys.set(page.order.orderNumber, page.returnedKeys);
		}
		if (orders.length === BATCH_SIZE) {
			await flush();
		}
	}
	await flush();
}

/** An order known only from a payment can be of a kind Amazon never lists, so it may be skipped. */
async function readOrderPage(tab: ReaderTab, { canSkip }: { canSkip: boolean }) {
	try {
		return await tab.read<AmazonOrderPage>("/read-amazon-order.js");
	} catch (error) {
		if (canSkip && error instanceof SyncStop && error.problem === "failed") {
			return null;
		}
		throw error;
	}
}

/** Listed orders, plus older ones a recent charge or refund belongs to. */
function pathsToRead(
	listed: AmazonListedOrder[],
	payments: AmazonPayments["payments"],
	{ until, today }: SyncRequest,
) {
	const paths = new Map(listed.map((order) => [order.orderNumber, order.detailPath]));
	const isLatestSync = until === today;
	for (const orderNumber of isLatestSync ? payments.flatMap((item) => item.orderNumbers) : []) {
		if (!paths.has(orderNumber)) {
			paths.set(orderNumber, detailPath(orderNumber));
		}
	}
	return new Map([...paths].flatMap(([key, path]) => (path ? [[key, path] as const] : [])));
}

async function listOrders({ tab, since, until, today }: SyncRequest) {
	const orders: AmazonListedOrder[] = [];
	for (const filter of timeFilters(since, until, today)) {
		let next: string | null = `/your-orders/orders?timeFilter=${filter}`;
		while (next) {
			await tab.goTo(new URL(next, url("/")).href);
			const page: AmazonOrderList = await tab.read<AmazonOrderList>("/read-amazon-order-list.js");
			orders.push(...page.orders);
			const isPastSince = page.orders.some((order) => order.orderedOn < since);
			next = isPastSince ? null : page.nextPath;
		}
	}
	return orders.filter((order) => order.orderedOn >= since && order.orderedOn <= until);
}

/** Amazon lists the last 3 months, or one calendar year at a time. */
function timeFilters(since: string, until: string, today: string) {
	if (since >= daysBefore(today, RECENT_DAYS)) {
		return ["months-3"];
	}
	const last = Number(until.slice(0, 4));
	const first = Number(since.slice(0, 4));
	return Array.from({ length: last - first + 1 }, (_, index) => `year-${last - index}`);
}

function detailPath(orderNumber: string) {
	return `/your-orders/order-details?orderID=${orderNumber}`;
}

function url(path: string) {
	return `${storeOrigin("amazon")}${path}`;
}

/** A hash, so Money Airport can tell accounts apart without holding Amazon's customer id. */
async function accountKeyOf(customerId: string) {
	const bytes = new TextEncoder().encode(`amazon:${customerId}`);
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
