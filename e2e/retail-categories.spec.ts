import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import {
	API,
	anOrder,
	categoryId,
	connectStore,
	getCharge,
	getOrder,
	partsOf,
	pay,
	sendOrders,
	setItemCategory,
} from "./helpers/retail";

async function categoriesOf(page: Parameters<typeof getOrder>[0], orderNumber: string) {
	const { items } = await getOrder(page, orderNumber);
	return items.map((item) => [item.category?.name ?? null, item.categorySource]);
}

test("a corrected product keeps the User's Category the next time", async ({ page }) => {
	const account = await connectStore(page);
	const coffee = { title: "Coffee", price: 500, productId: "B000000001" };
	await sendOrders(page, account, anOrder("555-1", [coffee]));
	expect(await categoriesOf(page, "555-1")).toEqual([["Groceries", "ai"]]);
	await setItemCategory(page, "555-1", "Coffee", "Dining");

	const renamed = { ...coffee, title: "Coffee, new label" };
	await sendOrders(page, account, anOrder("555-2", [renamed]));
	expect(await categoriesOf(page, "555-2")).toEqual([["Dining", "user"]]);
});

test("a product without an id is remembered by its title", async ({ page }) => {
	const account = await connectStore(page);
	await sendOrders(page, account, anOrder("555-3", [{ title: "Coffee", price: 500 }]));
	await setItemCategory(page, "555-3", "Coffee", "Dining");
	await sendOrders(page, account, anOrder("555-4", [{ title: "COFFEE", price: 700 }]));
	expect(await categoriesOf(page, "555-4")).toEqual([["Dining", "user"]]);
});

test("a mapped department wins over AI, and a mixed one does not", async ({ page }) => {
	await categoryId(page, "Household");
	const account = await connectStore(page, { store: "walmart" });
	await sendOrders(
		page,
		account,
		anOrder("555-5", [
			{ title: "Coffee filters", price: 300, department: "Household Essentials" },
			{ title: "Coffee gift box", price: 900, department: "Seasonal" },
			{ title: "Pumpkin", price: 400, department: "Seasonal" },
		]),
	);
	expect(await categoriesOf(page, "555-5")).toEqual([
		["Household", "department"],
		["Groceries", "ai"],
		[null, null],
	]);
});

test("an order with an item AI is unsure about waits for the User", async ({ page }) => {
	const account = await connectStore(page);
	const paid = await pay(page, { cents: 1100 });
	const result = await sendOrders(
		page,
		account,
		anOrder("555-6", [
			{ title: "Coffee", price: 500 },
			{ title: "Thing", price: 600 },
		]),
	);
	expect(result).toEqual({ orders: 1, applied: 0, review: 1 });
	expect((await getCharge(page, "555-6")).reason).toBe("pick_category");
	expect(await partsOf(page, paid)).toEqual([[-1100, "Uncategorized"]]);
});

test("an answer that is not one of the User's Categories counts as unsure", async ({ page }) => {
	const account = await connectStore(page);
	await sendOrders(page, account, anOrder("555-7", [{ title: "Not your category", price: 1 }]));
	expect(await categoriesOf(page, "555-7")).toEqual([[null, null]]);
});

test("orders are saved for review when AI is down", async ({ page }) => {
	const account = await connectStore(page);
	await pay(page, { cents: 800 });
	const result = await sendOrders(
		page,
		account,
		anOrder("555-8", [{ title: "Coffee while AI down", price: 800 }]),
	);
	expect(result).toEqual({ orders: 1, applied: 0, review: 1 });
	expect(await categoriesOf(page, "555-8")).toEqual([[null, null]]);
});

test("correcting an applied order recalculates only that split", async ({ page }) => {
	const account = await connectStore(page);
	const items = [
		{ title: "Coffee", price: 1000 },
		{ title: "Milk", price: 1000 },
		{ title: "Vitamin C", price: 1000 },
	];
	const first = await pay(page, { cents: 3211 });
	const second = await pay(page, { cents: 3333 });
	await sendOrders(page, account, anOrder("555-9", items, { total: 3211 }));
	await sendOrders(page, account, anOrder("555-10", items, { total: 3333 }));

	await setItemCategory(page, "555-9", "Coffee", "Dining");
	const parts = await partsOf(page, first);
	expect(parts.map(([, name]) => name).sort()).toEqual(["Dining", "Groceries", "Healthcare"]);
	expect(parts.reduce((sum, [amount]) => sum + Number(amount), 0)).toBe(-3211);
	expect(await partsOf(page, second)).toEqual([
		[-2222, "Groceries"],
		[-1111, "Healthcare"],
	]);

	await setItemCategory(page, "555-9", "Coffee", "Healthcare");
	await setItemCategory(page, "555-9", "Milk", "Healthcare");
	expect(await partsOf(page, first)).toEqual([[-3211, "Healthcare"]]);
});

test("deleting a remembered Category forgets the answer", async ({ page }) => {
	const account = await connectStore(page);
	const snacks = await categoryId(page, "Snacks");
	await sendOrders(page, account, anOrder("555-11", [{ title: "Coffee", price: 500 }]));
	await setItemCategory(page, "555-11", "Coffee", "Snacks");
	await page.request.delete(`${API}/categories/${snacks}`);
	await sendOrders(page, account, anOrder("555-12", [{ title: "Coffee", price: 700 }]));
	expect(await categoriesOf(page, "555-12")).toEqual([["Groceries", "ai"]]);
});

test("only the User's own expense Categories can be picked, and only for them", async ({
	page,
	browser,
}) => {
	const account = await connectStore(page);
	const order = anOrder("555-13", [{ title: "Coffee", price: 500 }]);
	await sendOrders(page, account, order);
	const item = (await getOrder(page, "555-13")).items[0];
	const other = await browser.newPage();
	await signUp(other);
	const theirCategory = await categoryId(other, "Dining");
	for (const id of [theirCategory, await categoryId(page, "Salary")]) {
		const response = await page.request.patch(`${API}/retail/items/${item?.id}`, {
			data: { categoryId: id },
		});
		expect(response.status()).toBe(400);
	}

	await setItemCategory(page, "555-13", "Coffee", "Giving");
	const theirAccount = await connectStore(other);
	await sendOrders(other, theirAccount, order);
	expect(await categoriesOf(other, "555-13")).toEqual([["Groceries", "ai"]]);
	await other.close();
});
