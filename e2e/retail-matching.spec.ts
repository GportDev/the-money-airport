import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import {
	API,
	aCharge,
	anOrder,
	applyCharge,
	categoryId,
	connectStore,
	dataOf,
	daysAgo,
	getCharge,
	getOrder,
	getTransaction,
	partsOf,
	pay,
	RETAIL,
	sendOrders,
	setItemCategory,
	undoCharge,
} from "./helpers/retail";

const TWO_CATEGORIES = [
	{ title: "Widget food", price: 3000 },
	{ title: "Widget soap", price: 2000 },
];

test.describe("matching", () => {
	test("points to the one Transaction that fits", async ({ page }) => {
		const account = await connectStore(page);
		const paid = await pay(page, { cents: 5000 });
		await pay(page, { cents: 5001 });
		await pay(page, { cents: 5000, name: "Corner Market" });
		await sendOrders(page, account, anOrder("222-1", TWO_CATEGORIES));
		const charge = await getCharge(page, "222-1");
		expect(charge).toMatchObject({ status: "review", reason: "pick_category" });
		expect(charge.transaction?.id).toBe(paid);
	});

	test("asks which Transaction it was when two fit", async ({ page }) => {
		const account = await connectStore(page);
		const first = await pay(page, { cents: 5000 });
		const second = await pay(page, { cents: 5000, date: daysAgo(1) });
		await sendOrders(page, account, anOrder("222-2", [{ title: "Coffee", price: 5000 }]));
		const charge = await getCharge(page, "222-2");
		expect(charge).toMatchObject({ status: "review", reason: "pick_transaction" });
		expect(charge.candidates.map((row) => row.id)).toEqual([first, second]);

		expect((await applyCharge(page, charge.id)).status()).toBe(400);
		expect((await applyCharge(page, charge.id, { transactionId: second })).status()).toBe(200);
		expect(await partsOf(page, second)).toEqual([[-5000, "Groceries"]]);
		expect(await partsOf(page, first)).toEqual([[-5000, "Uncategorized"]]);
	});

	test("waits while the Transaction is pending and applies once it posts", async ({ page }) => {
		const account = await connectStore(page);
		const linked = await page.request.post(`${API}/plaid/exchange-token`, {
			data: { publicToken: "public-sandbox-fake" },
		});
		expect(linked.status()).toBe(200);
		await sendOrders(
			page,
			account,
			anOrder("222-3", [{ title: "Coffee", price: 2599 }], {
				orderedOn: daysAgo(0),
				charges: [{ cardLast4: "3333" }],
			}),
		);
		expect((await getCharge(page, "222-3")).status).toBe("waiting");

		await page.request.post(`${API}/plaid/sync-all`);
		const charge = await getCharge(page, "222-3");
		expect(charge.status).toBe("applied");
		expect(await partsOf(page, charge.transaction?.id ?? "")).toEqual([[-2599, "Groceries"]]);
	});

	test("does not match other card digits", async ({ page }) => {
		const account = await connectStore(page);
		await page.request.post(`${API}/plaid/exchange-token`, {
			data: { publicToken: "public-sandbox-fake" },
		});
		await page.request.post(`${API}/plaid/sync-all`);
		await sendOrders(
			page,
			account,
			anOrder("222-4", [{ title: "Coffee", price: 2599 }], {
				orderedOn: daysAgo(0),
				charges: [{ cardLast4: "9999" }],
			}),
		);
		expect((await getCharge(page, "222-4")).status).toBe("waiting");
	});

	test("matches from 1 day before to 5 days after the charge", async ({ page }) => {
		const account = await connectStore(page);
		const chargedOn = daysAgo(8);
		const cases = [
			{ cents: 1001, date: daysAgo(10), status: "waiting" },
			{ cents: 1002, date: daysAgo(9), status: "applied" },
			{ cents: 1003, date: daysAgo(3), status: "applied" },
			{ cents: 1004, date: daysAgo(2), status: "waiting" },
		];
		for (const { cents, date } of cases) {
			await pay(page, { cents, date });
			const order = anOrder(`day-${cents}`, [{ title: "Coffee", price: cents }], {
				orderedOn: chargedOn,
			});
			await sendOrders(page, account, order);
		}
		for (const { cents, status } of cases) {
			expect((await getCharge(page, `day-${cents}`)).status, String(cents)).toBe(status);
		}
	});

	test("never matches a Transfer or another store", async ({ page }) => {
		const account = await connectStore(page, { store: "walmart" });
		const transfer = await pay(page, { cents: 4000, name: "WALMART.COM" });
		await page.request.patch(`${API}/transactions/${transfer}`, { data: { tags: ["transfer"] } });
		await pay(page, { cents: 4000, name: "SAMSCLUB #1234" });
		await pay(page, { cents: 4000, name: "SAM'S CLUB WALMART INC" });
		await sendOrders(page, account, anOrder("222-5", [{ title: "Coffee", price: 4000 }]));
		expect((await getCharge(page, "222-5")).status).toBe("waiting");
	});

	test("a Statement import that adds the Transaction settles the charge", async ({ page }) => {
		const account = await connectStore(page);
		await sendOrders(
			page,
			account,
			anOrder("222-6", [{ title: "Coffee", price: 6420 }], { orderedOn: "2026-09-14" }),
		);
		expect((await getCharge(page, "222-6")).status).toBe("no_match");

		const card = await dataOf<{ id: string }>(
			await page.request.post(`${API}/accounts`, {
				data: { name: "Card", type: "credit", displayGroup: "credit", currentBalance: 0 },
			}),
			201,
		);
		const file = readFileSync(
			path.join(__dirname, "statement-files/apple-card-2026-09.ofx"),
			"utf8",
		).replace("<NAME>Trader Joe&apos;s", "<NAME>AMAZON MKTPL");
		const { statement } = await dataOf<{ statement: { statementBalance: number | null } }>(
			await page.request.post(`${API}/accounts/${card.id}/statement-import/preview`, {
				data: { file },
			}),
		);
		await dataOf(
			await page.request.post(`${API}/accounts/${card.id}/statement-import`, {
				data: {
					file,
					statement: { ...statement, statementBalance: statement.statementBalance ?? 0 },
					unmatchedFitIds: [],
				},
			}),
			201,
		);
		expect((await getCharge(page, "222-6")).status).toBe("applied");
	});

	test("gives up after 14 days without a Transaction", async ({ page }) => {
		const account = await connectStore(page);
		await sendOrders(
			page,
			account,
			anOrder("222-7", [{ title: "Coffee", price: 700 }], { orderedOn: daysAgo(15) }),
		);
		await sendOrders(
			page,
			account,
			anOrder("222-8", [{ title: "Coffee", price: 700 }], { orderedOn: daysAgo(13) }),
		);
		expect((await getCharge(page, "222-7")).status).toBe("no_match");
		expect((await getCharge(page, "222-8")).status).toBe("waiting");
	});

	test("an order paid by gift card has nothing to match", async ({ page }) => {
		const account = await connectStore(page);
		await sendOrders(
			page,
			account,
			anOrder("222-9", [{ title: "Coffee", price: 700 }], { paidOtherwise: 700, charges: [] }),
		);
		expect((await getOrder(page, "222-9")).status).toBe("nothing");
	});
});

test.describe("splitting", () => {
	test("shares tax in proportion: $53.50 becomes $32.10 and $21.40", async ({ page }) => {
		const account = await connectStore(page);
		const paid = await pay(page, { cents: 5350 });
		await sendOrders(page, account, anOrder("333-1", TWO_CATEGORIES, { total: 5350, tax: 350 }));
		await setItemCategory(page, "333-1", "Widget food", "Groceries");
		const { id } = await getCharge(page, "333-1");
		expect((await applyCharge(page, id)).status()).toBe(400);

		await setItemCategory(page, "333-1", "Widget soap", "Household");
		expect((await getCharge(page, "333-1")).reason).toBe("ready");
		expect((await applyCharge(page, id)).status()).toBe(200);
		expect(await partsOf(page, paid)).toEqual([
			[-3210, "Groceries"],
			[-2140, "Household"],
		]);
		expect((await getCharge(page, "333-1")).status).toBe("applied");
	});

	test("parts add up when the shares do not divide evenly", async ({ page }) => {
		const account = await connectStore(page);
		const paid = await pay(page, { cents: 1000 });
		await sendOrders(
			page,
			account,
			anOrder(
				"333-2",
				[
					{ title: "Coffee", price: 333 },
					{ title: "Vitamin C", price: 333 },
					{ title: "Desk lamp", price: 333 },
				],
				{ total: 1000 },
			),
		);
		const parts = await partsOf(page, paid);
		expect(parts.map(([amount]) => amount).sort()).toEqual([-333, -333, -334]);
	});

	test("one Category for all items is set without a split", async ({ page }) => {
		const account = await connectStore(page);
		const paid = await pay(page, { cents: 900 });
		await sendOrders(
			page,
			account,
			anOrder("333-3", [
				{ title: "Coffee", price: 500 },
				{ title: "Milk", price: 400 },
				{ title: "Free sample", price: 0 },
			]),
		);
		const row = await getTransaction(page, paid);
		expect(row).toMatchObject({ isSplit: false, category: { name: "Groceries" } });
	});

	test("shipments charged apart give each Transaction its own items", async ({ page }) => {
		const account = await connectStore(page);
		const first = await pay(page, { cents: 3210 });
		const second = await pay(page, { cents: 2140 });
		await sendOrders(
			page,
			account,
			anOrder(
				"333-4",
				[
					{ title: "Coffee", price: 3000, shipment: "1" },
					{ title: "Vitamin C", price: 2000, shipment: "2" },
				],
				{
					total: 5350,
					tax: 350,
					charges: [
						{ key: "a", amount: 3210 },
						{ key: "b", amount: 2140 },
					],
				},
			),
		);
		expect(await partsOf(page, first)).toEqual([[-3210, "Groceries"]]);
		expect(await partsOf(page, second)).toEqual([[-2140, "Healthcare"]]);
	});

	test("asks for the items when two sets of shipments explain a charge", async ({ page }) => {
		const account = await connectStore(page);
		const paid = await pay(page, { cents: 1000 });
		await sendOrders(
			page,
			account,
			anOrder(
				"333-5",
				[
					{ title: "Coffee", price: 1000, shipment: "1" },
					{ title: "Vitamin C", price: 1000, shipment: "2" },
					{ title: "Desk lamp", price: 500, shipment: "3" },
				],
				{ charges: [{ amount: 1000 }] },
			),
		);
		const order = await getOrder(page, "333-5");
		expect(order.charges[0]).toMatchObject({ status: "review", reason: "pick_items" });

		const vitamin = order.items.find((item) => item.title === "Vitamin C");
		const applied = await applyCharge(page, order.charges[0]?.id ?? "", {
			itemIds: [vitamin?.id],
		});
		expect(applied.status()).toBe(200);
		expect(await partsOf(page, paid)).toEqual([[-1000, "Healthcare"]]);
	});

	test("one charge for two orders covers the items of both", async ({ page }) => {
		const account = await connectStore(page);
		const paid = await pay(page, { cents: 5000 });
		const one = anOrder("333-6", [{ title: "Coffee", price: 3000 }], { charges: [] });
		const two = anOrder("333-7", [{ title: "Vitamin C", price: 2000 }], { charges: [] });
		await sendOrders(page, account, {
			orders: [...one.orders, ...two.orders],
			charges: [aCharge("333-6", { amount: 5000, orderNumbers: ["333-6", "333-7"] })],
		});
		expect(await partsOf(page, paid)).toEqual([
			[-3000, "Groceries"],
			[-2000, "Healthcare"],
		]);
		expect((await getOrder(page, "333-7")).status).toBe("applied");
	});
});

test.describe("what wins", () => {
	const MIXED = [
		{ title: "Coffee", price: 3000 },
		{ title: "Vitamin C", price: 2000 },
	];

	test("leaves a Category or split made by hand until the User replaces it", async ({ page }) => {
		const account = await connectStore(page);
		const dining = await categoryId(page, "Dining");
		const shopping = await categoryId(page, "Shopping");
		const picked = await pay(page, { cents: 5000, categoryId: dining });
		await sendOrders(page, account, anOrder("444-1", MIXED));
		const charge = await getCharge(page, "444-1");
		expect(charge.status).toBe("by_you");
		expect(await partsOf(page, picked)).toEqual([[-5000, "Dining"]]);
		expect((await applyCharge(page, charge.id)).status()).toBe(409);

		const split = [
			{ categoryId: dining, amount: -1000 },
			{ categoryId: shopping, amount: -4000 },
		];
		await page.request.put(`${API}/transactions/${picked}/split`, { data: { parts: split } });
		const byHand = await partsOf(page, picked);
		expect(byHand).toHaveLength(2);

		expect((await applyCharge(page, charge.id, { replace: true })).status()).toBe(200);
		expect(await partsOf(page, picked)).toEqual([
			[-3000, "Groceries"],
			[-2000, "Healthcare"],
		]);
		expect((await undoCharge(page, charge.id)).status()).toBe(200);
		expect(await partsOf(page, picked)).toEqual(byHand);
	});

	test("Undo returns the earlier Category and lock, and the next sync leaves it", async ({
		page,
	}) => {
		const account = await connectStore(page);
		const paid = await pay(page, { cents: 5000 });
		const batch = anOrder("444-2", MIXED);
		expect(await sendOrders(page, account, batch)).toEqual({ orders: 1, applied: 1, review: 0 });
		const charge = await getCharge(page, "444-2");
		expect((await undoCharge(page, charge.id)).status()).toBe(200);
		expect(await partsOf(page, paid)).toEqual([[-5000, "Uncategorized"]]);

		await sendOrders(page, account, batch);
		expect(await getCharge(page, "444-2")).toMatchObject({ status: "review", reason: "ready" });
		expect(await partsOf(page, paid)).toEqual([[-5000, "Uncategorized"]]);
		expect((await undoCharge(page, charge.id)).status()).toBe(400);
	});

	test("a part edited by hand is not changed by a later sync or correction", async ({ page }) => {
		const account = await connectStore(page);
		const paid = await pay(page, { cents: 5000 });
		const batch = anOrder("444-3", MIXED);
		await sendOrders(page, account, batch);
		const part = (await getTransaction(page, paid)).split?.parts[1];
		await page.request.patch(`${API}/transactions/${part?.id}`, {
			data: { categoryId: await categoryId(page, "Giving") },
		});
		await sendOrders(page, account, batch);
		await setItemCategory(page, "444-3", "Coffee", "Dining");
		expect(await partsOf(page, paid)).toEqual([
			[-3000, "Groceries"],
			[-2000, "Giving"],
		]);
		expect((await getCharge(page, "444-3")).isEdited).toBe(true);
	});

	test("saving a Rule for the merchant skips what Retail Sync set", async ({ page }) => {
		const account = await connectStore(page);
		const set = await pay(page, { cents: 500, name: "AMAZON" });
		const plain = await pay(page, { cents: 900, name: "AMAZON" });
		await sendOrders(page, account, anOrder("444-4", [{ title: "Coffee", price: 500 }]));
		const saved = await dataOf<{ applied: number }>(
			await page.request.post(`${API}/transaction-rules`, {
				data: { merchant: "AMAZON", categoryId: await categoryId(page, "Shopping") },
			}),
			201,
		);
		expect(saved.applied).toBe(1);
		expect(await partsOf(page, set)).toEqual([[-500, "Groceries"]]);
		expect(await partsOf(page, plain)).toEqual([[-900, "Shopping"]]);
	});

	test("Apply all applies what is ready and counts what is left", async ({ page }) => {
		const account = await connectStore(page);
		const ready = await pay(page, { cents: 1500 });
		await pay(page, { cents: 1600 });
		await sendOrders(page, account, anOrder("444-5", [{ title: "Widget one", price: 1500 }]));
		await sendOrders(page, account, anOrder("444-6", [{ title: "Widget two", price: 1600 }]));
		await setItemCategory(page, "444-5", "Widget one", "Shopping");
		const result = await dataOf(await page.request.post(`${RETAIL}/apply-all`));
		expect(result).toEqual({ applied: 1, left: 1 });
		expect(await partsOf(page, ready)).toEqual([[-1500, "Shopping"]]);
	});

	test("disconnecting the store keeps the split", async ({ page }) => {
		const account = await connectStore(page);
		const paid = await pay(page, { cents: 5000 });
		await sendOrders(page, account, anOrder("444-7", MIXED));
		await dataOf(await page.request.delete(`${RETAIL}/accounts/${account}`));
		expect(await partsOf(page, paid)).toHaveLength(2);
	});

	test("another User's Transaction cannot be applied or read", async ({ page, browser }) => {
		const account = await connectStore(page);
		await sendOrders(page, account, anOrder("444-8", [{ title: "Coffee", price: 500 }]));
		const charge = await getCharge(page, "444-8");
		const other = await browser.newPage();
		await signUp(other);
		const theirs = await pay(other, { cents: 500 });
		expect((await applyCharge(page, charge.id, { transactionId: theirs })).status()).toBe(404);
		const read = await page.request.get(`${RETAIL}/transactions/${theirs}/purchase`);
		expect(read.status()).toBe(404);
		expect(await partsOf(other, theirs)).toEqual([[-500, "Uncategorized"]]);
		await other.close();
	});
});
