import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import {
	API,
	aCharge,
	anOrder,
	applyCharge,
	type Batch,
	type Charge,
	categoryId,
	connectStore,
	daysAgo,
	getCharge,
	getTransaction,
	pay,
	sendOrders,
	setItemCategory,
	undoCharge,
} from "./helpers/retail";

const REFUND = 1;

function returned(batch: Batch, input: Partial<Charge>) {
	const [order] = batch.orders;
	return {
		...batch,
		charges: [
			...batch.charges,
			aCharge(order?.orderNumber ?? "", {
				key: "refund",
				kind: "refund",
				chargedOn: daysAgo(1),
				covers: "items",
				...input,
			}),
		],
	};
}

function mixedOrder(orderNumber: string) {
	return anOrder(orderNumber, [
		{ title: "Coffee", price: 3000 },
		{ title: "Vitamin C", price: 2000 },
		{ title: "Desk lamp", price: 1000 },
	]);
}

async function refundPosted(page: Page, cents: number, categoryIdToUse?: string) {
	return pay(page, {
		cents: -cents,
		name: "AMAZON REFUND",
		date: daysAgo(0),
		categoryId: categoryIdToUse,
	});
}

/** An applied $60.00 purchase in three parts, and what it was split into. */
async function purchase(page: Page, orderNumber: string) {
	const account = await connectStore(page);
	const paid = await pay(page, { cents: 6000 });
	const batch = mixedOrder(orderNumber);
	await sendOrders(page, account, batch);
	const parts = (await getTransaction(page, paid)).split?.parts ?? [];
	expect(parts).toHaveLength(3);
	const partId = (name: string) => parts.find((part) => part.category?.name === name)?.id;
	return { account, paid, batch, partId };
}

test("links a refund to the part that holds the returned item", async ({ page }) => {
	const { account, batch, partId } = await purchase(page, "666-1");
	const refund = await refundPosted(page, 2000);
	await sendOrders(page, account, returned(batch, { amount: 2000, itemKeys: ["Vitamin C"] }));
	expect((await getCharge(page, "666-1", REFUND)).status).toBe("applied");
	expect(await getTransaction(page, refund)).toMatchObject({
		category: { name: "Healthcare" },
		refund: { of: { id: partId("Healthcare") } },
	});
});

test("asks which one it was when two refunds have the same amount", async ({ page }) => {
	const { account, batch } = await purchase(page, "666-2");
	await refundPosted(page, 2000);
	await refundPosted(page, 2000);
	await sendOrders(page, account, returned(batch, { amount: 2000, itemKeys: ["Vitamin C"] }));
	const charge = await getCharge(page, "666-2", REFUND);
	expect(charge).toMatchObject({ status: "review", reason: "pick_transaction" });
	expect(charge.candidates).toHaveLength(2);
});

test("asks for the part when the returned items sit in two", async ({ page }) => {
	const { account, batch, partId } = await purchase(page, "666-3");
	const refund = await refundPosted(page, 3000);
	const itemKeys = ["Vitamin C", "Desk lamp"];
	await sendOrders(page, account, returned(batch, { amount: 3000, itemKeys }));
	const charge = await getCharge(page, "666-3", REFUND);
	expect(charge).toMatchObject({ status: "review", reason: "pick_part" });
	expect(charge.parts).toHaveLength(3);

	const picked = await applyCharge(page, charge.id, { partId: partId("Shopping") });
	expect(picked.status()).toBe(200);
	expect(await getTransaction(page, refund)).toMatchObject({
		category: { name: "Shopping" },
		refund: { of: { id: partId("Shopping") } },
	});
});

test("links an unnamed refund only when the purchase has one Category", async ({ page }) => {
	const { account, batch } = await purchase(page, "666-4");
	await refundPosted(page, 400);
	await sendOrders(page, account, returned(batch, { amount: 400, covers: "unknown" }));
	expect((await getCharge(page, "666-4", REFUND)).reason).toBe("pick_part");

	await pay(page, { cents: 1200 });
	const refund = await refundPosted(page, 300);
	const single = anOrder("666-5", [{ title: "Milk", price: 1200 }]);
	await sendOrders(page, account, returned(single, { key: "r5", amount: 300, covers: "unknown" }));
	expect((await getCharge(page, "666-5", REFUND)).status).toBe("applied");
	expect((await getTransaction(page, refund)).category?.name).toBe("Groceries");
});

test("never changes a refund the User linked or categorized", async ({ page }) => {
	const { account, batch, partId } = await purchase(page, "666-6");
	const refund = await refundPosted(page, 2000);
	await page.request.put(`${API}/transactions/${refund}/refund`, {
		data: { originalId: partId("Groceries") },
	});
	await sendOrders(page, account, returned(batch, { amount: 2000, itemKeys: ["Vitamin C"] }));
	expect((await getCharge(page, "666-6", REFUND)).status).toBe("by_you");
	expect(await getTransaction(page, refund)).toMatchObject({
		category: { name: "Groceries" },
		refund: { of: { id: partId("Groceries") } },
	});
});

test("a refund to a gift card has nothing to match", async ({ page }) => {
	const { account, batch } = await purchase(page, "666-7");
	await refundPosted(page, 2000);
	await sendOrders(
		page,
		account,
		returned(batch, { amount: 2000, method: "store_credit", itemKeys: ["Vitamin C"] }),
	);
	const charge = await getCharge(page, "666-7", REFUND);
	expect(charge.status).toBe("nothing");
	expect((await applyCharge(page, charge.id)).status()).toBe(400);
});

test("a recalculated split keeps the refund on the returned item's part", async ({ page }) => {
	const { account, batch, paid } = await purchase(page, "666-8");
	const refund = await refundPosted(page, 2000);
	await sendOrders(page, account, returned(batch, { amount: 2000, itemKeys: ["Vitamin C"] }));

	await setItemCategory(page, "666-8", "Coffee", "Dining");
	expect((await getTransaction(page, refund)).category?.name).toBe("Healthcare");

	await setItemCategory(page, "666-8", "Vitamin C", "Shopping");
	const parts = (await getTransaction(page, paid)).split?.parts;
	const shopping = parts?.find((part) => part.category?.name === "Shopping");
	expect(shopping?.amount).toBe(-3000);
	expect(await getTransaction(page, refund)).toMatchObject({
		category: { name: "Shopping" },
		refund: { of: { id: shopping?.id } },
	});
});

test("Undo takes the link off and returns the refund's Category", async ({ page }) => {
	const { account, batch } = await purchase(page, "666-9");
	const refund = await refundPosted(page, 2000);
	const withRefund = returned(batch, { amount: 2000, itemKeys: ["Vitamin C"] });
	await sendOrders(page, account, withRefund);
	const charge = await getCharge(page, "666-9", REFUND);
	expect((await undoCharge(page, charge.id)).status()).toBe(200);
	await sendOrders(page, account, withRefund);
	expect((await getCharge(page, "666-9", REFUND)).status).toBe("review");
	expect(await getTransaction(page, refund)).toMatchObject({
		category: { name: "Uncategorized" },
		refund: { of: null },
	});
});

test("waits for the purchase, and follows it when the purchase is undone", async ({ page }) => {
	const account = await connectStore(page);
	await pay(page, { cents: 900 });
	const refund = await refundPosted(page, 900);
	const batch = returned(anOrder("666-10", [{ title: "Thing", price: 900 }]), {
		amount: 900,
		itemKeys: ["Thing"],
	});
	await sendOrders(page, account, batch);
	expect(await getCharge(page, "666-10", REFUND)).toMatchObject({
		status: "waiting",
		reason: "purchase",
	});

	await setItemCategory(page, "666-10", "Thing", "Shopping");
	const { id } = await getCharge(page, "666-10");
	expect((await applyCharge(page, id)).status()).toBe(200);
	expect((await getTransaction(page, refund)).category?.name).toBe("Shopping");

	expect((await undoCharge(page, id)).status()).toBe(200);
	expect(await getTransaction(page, refund)).toMatchObject({
		category: { name: "Uncategorized" },
		refund: { of: null },
	});
});

test("another User's refund answers 404", async ({ page, browser }) => {
	const { account, batch } = await purchase(page, "666-11");
	const refund = await refundPosted(page, 2000);
	await sendOrders(page, account, returned(batch, { amount: 2000, itemKeys: ["Vitamin C"] }));
	const charge = await getCharge(page, "666-11", REFUND);
	const other = await browser.newPage();
	await signUp(other);
	expect((await undoCharge(other, charge.id)).status()).toBe(404);
	expect((await applyCharge(other, charge.id)).status()).toBe(404);
	await other.close();
	expect((await getTransaction(page, refund)).category?.name).toBe("Healthcare");
	expect(await categoryId(page, "Healthcare")).toBeTruthy();
});
