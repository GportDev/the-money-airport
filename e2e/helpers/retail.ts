import { type APIResponse, expect, type Page } from "@playwright/test";

export const API = "http://localhost:3000/api";
export const RETAIL = `${API}/retail`;

export type RetailStore = "amazon" | "walmart" | "sams_club" | "home_depot" | "lowes";

type ItemInput = {
	title: string;
	price: number;
	key?: string;
	productId?: string | null;
	department?: string | null;
	quantity?: number;
	tax?: number | null;
	shipment?: string | null;
};

export type Item = Required<ItemInput>;
export type Charge = {
	key: string;
	kind: "charge" | "refund";
	method: "card" | "store_credit";
	amount: number;
	chargedOn: string;
	cardLast4: string | null;
	orderNumbers: string[];
	covers: "order" | "items" | "unknown";
	itemKeys: string[];
};
export type Order = {
	orderNumber: string;
	orderedOn: string;
	currency: string;
	total: number;
	tax: number | null;
	shipping: number | null;
	paidOtherwise: number;
	url: string;
	items: Item[];
};
export type Batch = { orders: Order[]; charges: Charge[] };

type Category = { id: string; name: string } | null;
export type ChargeDetail = {
	id: string;
	kind: string;
	amount: number;
	cardLast4: string | null;
	status: string;
	reason: string | null;
	itemIds: string[];
	transaction: { id: string } | null;
	candidates: { id: string }[];
	parts: { id: string; amount: number; category: Category }[];
	isEdited: boolean;
	canUndo: boolean;
};
export type OrderDetail = {
	id: string;
	orderNumber: string;
	orderedOn: string;
	total: number;
	tax: number | null;
	paidOtherwise: number;
	status: string | null;
	items: {
		id: string;
		title: string;
		department: string | null;
		quantity: number;
		price: number;
		category: Category;
		categorySource: string | null;
	}[];
	charges: ChargeDetail[];
};
export type TransactionDetail = {
	id: string;
	amount: number;
	category: Category;
	isSplit: boolean;
	isRefund: boolean;
	split: { parts: { id: string; amount: number; category: Category }[] } | null;
	refund: { of: { id: string } | null };
};

export function daysAgo(days: number) {
	return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

export async function dataOf<T>(response: APIResponse, status = 200): Promise<T> {
	expect(response.status(), await response.text()).toBe(status);
	return ((await response.json()) as { data: T }).data;
}

export async function connectStore(
	page: Page,
	input: { store?: RetailStore; label?: string; accountKey?: string | null } = {},
) {
	const account = await dataOf<{ id: string }>(
		await page.request.post(`${RETAIL}/accounts`, {
			data: { store: "amazon", label: "My Amazon", accountKey: null, ...input },
		}),
		201,
	);
	return account.id;
}

export function anItem(input: ItemInput): Item {
	return {
		key: input.title,
		productId: null,
		department: null,
		quantity: 1,
		tax: null,
		shipment: null,
		...input,
	};
}

/** An order whose total defaults to its items, with one card charge for all of it. */
export function anOrder(
	orderNumber: string,
	items: ItemInput[],
	overrides: Partial<Order> & { charges?: Partial<Charge>[] } = {},
): Batch {
	const { charges, ...order } = overrides;
	const total = order.total ?? items.reduce((sum, item) => sum + item.price, 0);
	const orderedOn = order.orderedOn ?? daysAgo(3);
	return {
		orders: [
			{
				orderNumber,
				orderedOn,
				currency: "USD",
				tax: null,
				shipping: null,
				paidOtherwise: 0,
				url: `https://www.amazon.com/your-orders/order-details?orderID=${orderNumber}`,
				...order,
				total,
				items: items.map(anItem),
			},
		],
		charges: (charges ?? [{}]).map((charge, index) =>
			aCharge(orderNumber, {
				key: `${orderNumber}-${index}`,
				amount: total - (order.paidOtherwise ?? 0),
				chargedOn: orderedOn,
				...charge,
			}),
		),
	};
}

export function aCharge(orderNumber: string, input: Partial<Charge>): Charge {
	return {
		key: `${orderNumber}-extra`,
		kind: "charge",
		method: "card",
		amount: 1,
		chargedOn: daysAgo(3),
		cardLast4: null,
		orderNumbers: [orderNumber],
		covers: "unknown",
		itemKeys: [],
		...input,
	};
}

export function postOrders(page: Page, accountId: string, batch: unknown) {
	return page.request.post(`${RETAIL}/accounts/${accountId}/orders`, { data: batch });
}

export async function sendOrders(page: Page, accountId: string, batch: Batch) {
	return dataOf<{ orders: number; applied: number; review: number }>(
		await postOrders(page, accountId, batch),
	);
}

export async function listOrders(page: Page) {
	return dataOf<{ id: string; status: string | null; account: { id: string } }[]>(
		await page.request.get(`${RETAIL}/orders?limit=100`),
	);
}

export async function getOrder(page: Page, orderNumber: string) {
	for (const { id } of await listOrders(page)) {
		const order = await dataOf<OrderDetail>(await page.request.get(`${RETAIL}/orders/${id}`));
		if (order.orderNumber === orderNumber) {
			return order;
		}
	}
	throw new Error(`No order ${orderNumber}`);
}

/** The only charge of an order, or the one at `index`. */
export async function getCharge(page: Page, orderNumber: string, index = 0) {
	const charge = (await getOrder(page, orderNumber)).charges[index];
	if (!charge) {
		throw new Error(`Order ${orderNumber} has no charge ${index}`);
	}
	return charge;
}

export async function pay(
	page: Page,
	input: { cents: number; name?: string; date?: string; categoryId?: string; accountId?: string },
) {
	const row = await dataOf<{ id: string }>(
		await page.request.post(`${API}/transactions`, {
			data: {
				name: input.name ?? "AMAZON MKTPL*2K4",
				amount: -input.cents,
				date: input.date ?? daysAgo(2),
				categoryId: input.categoryId,
				bankAccountId: input.accountId,
			},
		}),
		201,
	);
	return row.id;
}

export async function getTransaction(page: Page, id: string) {
	return dataOf<TransactionDetail>(await page.request.get(`${API}/transactions/${id}`));
}

/** `[amount, Category]` for each part, or for the whole Transaction when it is not split. */
export async function partsOf(page: Page, id: string) {
	const row = await getTransaction(page, id);
	return (row.split?.parts ?? [row]).map((part) => [part.amount, part.category?.name]);
}

export async function categoryId(page: Page, name: string) {
	const rows = await dataOf<{ id: string; name: string }[]>(
		await page.request.get(`${API}/categories`),
	);
	const found = rows.find((row) => row.name === name);
	if (found) {
		return found.id;
	}
	const created = await dataOf<{ id: string }>(
		await page.request.post(`${API}/categories`, {
			data: { name, icon: "🏷️", kind: "expense" },
		}),
		201,
	);
	return created.id;
}

export async function setItemCategory(
	page: Page,
	orderNumber: string,
	title: string,
	name: string,
) {
	const item = (await getOrder(page, orderNumber)).items.find((row) => row.title === title);
	const response = await page.request.patch(`${RETAIL}/items/${item?.id}`, {
		data: { categoryId: await categoryId(page, name) },
	});
	expect(response.status(), await response.text()).toBe(200);
}

export function applyCharge(page: Page, chargeId: string, data: Record<string, unknown> = {}) {
	return page.request.post(`${RETAIL}/charges/${chargeId}/apply`, { data });
}

export function undoCharge(page: Page, chargeId: string) {
	return page.request.post(`${RETAIL}/charges/${chargeId}/undo`);
}
