import { connectAndSync, expect, expectSyncState, syncNow, test } from "./helpers/extension";
import { type GlassOrder, samsClubPages, walmartPages } from "./helpers/glass-pages";
import { daysAgo, getOrder, listOrders, partsOf, pay } from "./helpers/retail";
import { StoreServer } from "./helpers/store-server";

const VISA = "Visa ending in 1234";
const GROCERY = "976759";
const ELECTRONICS = "3944";

const walmart = new StoreServer(4592, walmartPages([]));
const samsClub = new StoreServer(4593, samsClubPages([]));

test.beforeAll(() => Promise.all([walmart.start(), samsClub.start()]));
test.afterAll(() => Promise.all([walmart.stop(), samsClub.stop()]));

function anOrder(input: Partial<GlassOrder> = {}): GlassOrder {
	return {
		number: "200012345678901",
		date: daysAgo(4),
		items: [{ id: "111", name: "Whole milk", price: 400, department: GROCERY }],
		payments: [{ description: VISA }],
		...input,
	};
}

test("uses final prices for substituted and weighed items, and splits by department", async ({
	page,
	extensionId,
}) => {
	const paid = await pay(page, { cents: 5400, name: "WALMART.COM", date: daysAgo(3) });
	walmart.pages = walmartPages([
		anOrder({
			tax: 400,
			items: [
				{ id: "111", name: "Bananas, 2.31 lb", price: 137, department: GROCERY },
				{ id: "112", name: "Store brand oats", price: 863, department: GROCERY },
				{ id: "113", name: "Name brand oats", price: 999, state: "UNAVAILABLE" },
				{ id: "114", name: "Headphones", price: 4000, department: ELECTRONICS },
			],
		}),
	]);
	await connectAndSync(page, extensionId, "Walmart", "My Walmart");
	const order = await getOrder(page, "200012345678901");
	expect(order).toMatchObject({ total: 5400, tax: 400 });
	expect(order.items).toMatchObject([
		{ title: "Bananas, 2.31 lb", price: 137, department: "Food", categorySource: "department" },
		{ title: "Store brand oats", price: 863, department: "Food" },
		{ title: "Headphones", price: 4000, department: "Electronics" },
	]);
	expect(await partsOf(page, paid)).toEqual([
		[-4320, "Shopping"],
		[-1080, "Groceries"],
	]);
});

test("each card of an in-store purchase is its own charge", async ({ page, extensionId }) => {
	walmart.pages = walmartPages([
		anOrder({
			caption: "Store purchase",
			items: [{ id: "111", name: "Whole milk", price: 5000 }],
			payments: [
				{ description: VISA, amount: 3000 },
				{ description: "Mastercard ending in 9876", amount: 2000 },
			],
		}),
	]);
	const first = await pay(page, { cents: 3000, name: "WAL-MART #1234", date: daysAgo(4) });
	const second = await pay(page, { cents: 2000, name: "WM SUPERCENTER #1234", date: daysAgo(4) });
	await connectAndSync(page, extensionId, "Walmart", "My Walmart");
	const { charges } = await getOrder(page, "200012345678901");
	expect(charges.map((charge) => [charge.amount, charge.status]).sort()).toEqual([
		[2000, "applied"],
		[3000, "applied"],
	]);
	expect(await partsOf(page, first)).toEqual([[-3000, "Groceries"]]);
	expect(await partsOf(page, second)).toEqual([[-2000, "Groceries"]]);
});

test("a gift card lowers the charge, and the tip is charged apart", async ({
	page,
	extensionId,
}) => {
	walmart.pages = walmartPages([
		anOrder({
			items: [{ id: "111", name: "Whole milk", price: 5000 }],
			tip: 500,
			payments: [{ description: VISA }, { description: "Gift card ending in 5555", amount: 1500 }],
		}),
	]);
	await connectAndSync(page, extensionId, "Walmart", "My Walmart");
	const order = await getOrder(page, "200012345678901");
	expect(order).toMatchObject({ total: 5500, paidOtherwise: 1500 });
	expect(order.charges.map((charge) => charge.amount).sort((a, b) => a - b)).toEqual([500, 3500]);
});

test("reads a Sam's Club purchase from what its page draws", async ({ page, extensionId }) => {
	const paid = await pay(page, { cents: 2708, name: "SAMSCLUB #4321", date: daysAgo(4) });
	const other = await pay(page, { cents: 2708, name: "WALMART.COM", date: daysAgo(4) });
	samsClub.pages = samsClubPages([
		anOrder({
			number: "415142608087938010742",
			caption: "In club",
			tax: 208,
			items: [
				{ id: "221", name: "Whole milk, 2 pk", price: 1310 },
				{ id: "222", name: "Brown eggs", price: 1190, quantity: 2 },
			],
		}),
	]);
	await connectAndSync(page, extensionId, "Sam's Club", "My Sam's");
	const order = await getOrder(page, "415142608087938010742");
	expect(order).toMatchObject({ total: 2708, tax: 208, orderedOn: daysAgo(4) });
	expect(order.items).toMatchObject([
		{ title: "Whole milk, 2 pk", price: 1310 },
		{ title: "Brown eggs", price: 1190, quantity: 2 },
	]);
	expect(order.charges[0]?.transaction?.id).toBe(paid);
	expect(await partsOf(page, other)).not.toEqual([[-2708, "Groceries"]]);
});

test("stops at Robot or human?, and at an unknown page", async ({ page, extensionId }) => {
	walmart.pages = walmartPages([anOrder()]);
	await connectAndSync(page, extensionId, "Walmart", "My Walmart");
	walmart.pages = () => ({ html: "<title>Robot or human?</title>" });
	await syncNow(page, "The store asks to confirm you are a person");
	await expect(page.getByRole("link", { name: "Sign in to Walmart to resume" })).toBeVisible();

	const known = walmartPages([anOrder(), anOrder({ number: "200099999999999" })]);
	walmart.pages = (path, query) =>
		path.endsWith("999") ? { html: "<main>New layout</main>" } : known(path, query);
	await syncNow(page, "A store page did not look as expected");
	await expectSyncState(page, "My Walmart", "failed");
	expect(await listOrders(page)).toHaveLength(1);
});

test("saves nothing when the list belongs to another Walmart account", async ({
	page,
	extensionId,
}) => {
	walmart.pages = walmartPages([anOrder()]);
	await connectAndSync(page, extensionId, "Walmart", "My Walmart");
	walmart.pages = walmartPages([anOrder({ number: "200077777777777" })]);
	await syncNow(page, "This browser is signed in to another store account");
	expect(await listOrders(page)).toHaveLength(1);
});
