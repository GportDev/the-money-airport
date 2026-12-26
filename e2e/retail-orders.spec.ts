import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import {
	aCharge,
	anOrder,
	connectStore,
	dataOf,
	getOrder,
	listOrders,
	postOrders,
	RETAIL,
	sendOrders,
} from "./helpers/retail";

const VAGUE = [{ title: "Widget A", price: 3000 }];

test("keeps an order once when the same batch is sent twice", async ({ page }) => {
	const account = await connectStore(page);
	const batch = anOrder("111-1", [
		{ title: "Widget A", price: 3000 },
		{ title: "Widget B", price: 2000 },
	]);
	expect(await sendOrders(page, account, batch)).toEqual({ orders: 1, applied: 0, review: 0 });
	await sendOrders(page, account, batch);

	expect(await listOrders(page)).toHaveLength(1);
	const order = await getOrder(page, "111-1");
	expect(order.items.map((item) => item.title)).toEqual(["Widget A", "Widget B"]);
	expect(order.charges).toHaveLength(1);
});

test("adds a refund that arrives after the order was stored", async ({ page }) => {
	const account = await connectStore(page);
	const batch = anOrder("111-2", VAGUE);
	await sendOrders(page, account, batch);
	batch.charges.push(aCharge("111-2", { key: "refund", kind: "refund", amount: 3000 }));
	await sendOrders(page, account, batch);

	const order = await getOrder(page, "111-2");
	expect(order.charges.map((charge) => charge.kind)).toEqual(["charge", "refund"]);
});

test("saves nothing when one order in the batch is invalid", async ({ page }) => {
	const account = await connectStore(page);
	const good = anOrder("111-3", VAGUE);
	const bad = anOrder("111-4", [{ title: "Widget B", price: -5 }]);
	const response = await postOrders(page, account, {
		orders: [...good.orders, ...bad.orders],
		charges: [],
	});
	expect(response.status()).toBe(400);
	expect(await response.text()).toContain("orders.1.items.0.price");
	expect(await listOrders(page)).toEqual([]);
});

test("rejects fields it does not know, such as a shipping address", async ({ page }) => {
	const account = await connectStore(page);
	const { orders, charges } = anOrder("111-5", VAGUE);
	const response = await postOrders(page, account, {
		orders: orders.map((order) => ({ ...order, shippingAddress: "1 Main St" })),
		charges,
	});
	expect(response.status()).toBe(400);
	const text = await response.text();
	expect(text).toContain("shippingAddress");
	expect(text).not.toContain("Main St");
	expect(await listOrders(page)).toEqual([]);
});

test("rejects a batch over 100 orders and an order over 200 items", async ({ page }) => {
	const account = await connectStore(page);
	const many = Array.from({ length: 101 }, (_, index) => anOrder(`many-${index}`, VAGUE).orders[0]);
	expect((await postOrders(page, account, { orders: many, charges: [] })).status()).toBe(400);
	const items = Array.from({ length: 201 }, (_, index) => ({ title: `Widget ${index}`, price: 1 }));
	expect((await postOrders(page, account, anOrder("big", items))).status()).toBe(400);
});

test("keeps the orders of two accounts at the same store apart", async ({ page }) => {
	const mine = await connectStore(page, { label: "Mine" });
	const theirs = await connectStore(page, { label: "Theirs" });
	await sendOrders(page, mine, anOrder("111-6", VAGUE));
	await sendOrders(page, theirs, anOrder("111-6", VAGUE));
	const accounts = (await listOrders(page)).map((order) => order.account.id);
	expect(accounts.sort()).toEqual([mine, theirs].sort());

	await dataOf(await page.request.delete(`${RETAIL}/accounts/${mine}`));
	expect((await listOrders(page)).map((order) => order.account.id)).toEqual([theirs]);
});

test("connecting the same store login again returns its account", async ({ page }) => {
	const accountKey = "ab".repeat(32);
	const first = await connectStore(page, { accountKey });
	expect(await connectStore(page, { accountKey, label: "Again" })).toBe(first);
});

test("reports each sync state, with its reason", async ({ page }) => {
	const account = await connectStore(page);
	const put = (data: object) =>
		page.request.put(`${RETAIL}/accounts/${account}/sync-state`, { data });
	await dataOf(await put({ state: "sign_in", error: "The store asks for a sign-in" }));
	const read = async () =>
		(
			await dataOf<{ syncState: string; syncError: string | null; lastSyncedAt: string | null }[]>(
				await page.request.get(`${RETAIL}/accounts`),
			)
		)[0];
	expect(await read()).toMatchObject({
		syncState: "sign_in",
		syncError: "The store asks for a sign-in",
		lastSyncedAt: null,
	});
	await dataOf(await put({ state: "synced" }));
	expect(await read()).toMatchObject({ syncState: "synced", syncError: null });
	expect((await read())?.lastSyncedAt).not.toBeNull();
});

test("another User's store account, order, item, and charge answer 404", async ({
	page,
	browser,
}) => {
	const account = await connectStore(page);
	await sendOrders(page, account, anOrder("111-7", VAGUE));
	const order = await getOrder(page, "111-7");
	const [item] = order.items;
	const [charge] = order.charges;

	const other = await browser.newPage();
	await signUp(other);
	const category = await dataOf<{ id: string }[]>(
		await other.request.get("http://localhost:3000/api/categories"),
	);
	const attempts = [
		other.request.patch(`${RETAIL}/accounts/${account}`, { data: { label: "Taken" } }),
		other.request.put(`${RETAIL}/accounts/${account}/sync-state`, { data: { state: "synced" } }),
		other.request.post(`${RETAIL}/accounts/${account}/orders`, { data: anOrder("x", VAGUE) }),
		other.request.delete(`${RETAIL}/accounts/${account}`),
		other.request.get(`${RETAIL}/orders/${order.id}`),
		other.request.patch(`${RETAIL}/items/${item?.id}`, {
			data: { categoryId: category[0]?.id },
		}),
		other.request.post(`${RETAIL}/charges/${charge?.id}/apply`, { data: {} }),
		other.request.post(`${RETAIL}/charges/${charge?.id}/undo`),
	];
	for (const response of await Promise.all(attempts)) {
		expect(response.status(), response.url()).toBe(404);
	}
	expect(await listOrders(other)).toEqual([]);
	await other.close();

	expect(await getOrder(page, "111-7")).toEqual(order);
	const accounts = await dataOf<{ label: string; syncState: string }[]>(
		await page.request.get(`${RETAIL}/accounts`),
	);
	expect(accounts).toMatchObject([{ label: "My Amazon", syncState: "never" }]);
});

test("asks for a session on every endpoint", async ({ request }) => {
	const id = "00000000-0000-4000-8000-000000000000";
	const responses = await Promise.all([
		request.get(`${RETAIL}/accounts`),
		request.post(`${RETAIL}/accounts`, { data: {} }),
		request.post(`${RETAIL}/accounts/${id}/orders`, { data: {} }),
		request.get(`${RETAIL}/orders`),
		request.post(`${RETAIL}/apply-all`),
	]);
	expect(responses.map((response) => response.status())).toEqual([401, 401, 401, 401, 401]);
});
