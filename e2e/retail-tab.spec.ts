import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
	API,
	anOrder,
	categoryId,
	connectStore,
	daysAgo,
	getCharge,
	partsOf,
	pay,
	RETAIL,
	sendOrders,
	setItemCategory,
} from "./helpers/retail";

type FakeSync = {
	orders: number;
	applied: number;
	review: number;
	problem?: string;
	message?: string;
};

/** Answers like the extension's content script does. */
async function installExtension(page: Page, accountIds: string[], sync?: FakeSync) {
	await page.addInitScript(
		({ accountIds, sync }) => {
			window.addEventListener("message", (event) => {
				if (event.data?.source !== "money-airport") return;
				const { requestId, message } = event.data;
				const answers: Record<string, unknown> = {
					accounts: accountIds.map((id) => ({ id })),
					"open-connect": null,
					sync: { problem: null, message: null, ...sync },
				};
				document.documentElement.dataset.asked = JSON.stringify(message);
				window.postMessage(
					{
						source: "money-airport-extension",
						requestId,
						answer: answers[message.type],
						isLost: false,
					},
					window.location.origin,
				);
			});
		},
		{ accountIds, sync },
	);
}

const openTab = (page: Page) => page.goto("/transactions?tab=retail");
const orders = (page: Page) => page.getByRole("list", { name: "Orders" });
const drawer = (page: Page) => page.getByRole("dialog");

async function pickCategory(page: Page, item: string, category: string) {
	await page.getByRole("combobox", { name: `Category for ${item}` }).click();
	await page.getByLabel("Search categories").fill(category);
	await page.getByRole("option", { name: category }).click();
}

test("explains Retail Sync and how to install the extension when no store is connected", async ({
	page,
}) => {
	await openTab(page);
	await expect(page.getByRole("heading", { name: "See what you bought" })).toBeVisible();
	await expect(page.getByRole("list", { name: "Install the extension" })).toBeVisible();
	await expect(page.getByRole("button", { name: "Connect a store" })).toHaveCount(0);
});

test("offers one connect button when the extension is installed", async ({ page }) => {
	await installExtension(page, []);
	await openTab(page);
	await page.getByRole("button", { name: "Connect a store" }).click();
	await expect(page.locator("html")).toHaveAttribute("data-asked", /open-connect/);
	await expect(page.getByRole("list", { name: "Install the extension" })).toHaveCount(0);
});

test("lists orders newest first and keeps them readable without the extension", async ({
	page,
}) => {
	const account = await connectStore(page);
	await sendOrders(
		page,
		account,
		anOrder("111-1", [{ title: "Lamp", price: 2000 }], { orderedOn: daysAgo(9) }),
	);
	await sendOrders(page, account, anOrder("111-2", [{ title: "Backpack", price: 3000 }]));
	await openTab(page);
	const rows = orders(page).getByRole("button");
	await expect(rows).toHaveCount(2);
	await expect(rows.first()).toContainText("Backpack");
	await expect(rows.first()).toContainText("$30.00");
	await expect(rows.first()).toContainText("Waiting for the bank charge");
	await expect(page.getByRole("list", { name: "Install the extension" })).toBeVisible();
	await expect(page.getByRole("button", { name: "Sync now" })).toHaveCount(0);
});

test("shows the state of each store account", async ({ page }) => {
	const states = [
		["First", { state: "syncing" }, "First sync running"],
		["Second", { state: "synced" }, "Synced just now"],
		["Third", { state: "sign_in" }, "Sign in to Amazon to resume"],
		[
			"Fourth",
			{ state: "failed", error: "Amazon changed its order page" },
			"Failed: Amazon changed its order page",
		],
	] as const;
	for (const [label, data] of states) {
		const id = await connectStore(page, { label });
		expect((await page.request.put(`${RETAIL}/accounts/${id}/sync-state`, { data })).ok()).toBe(
			true,
		);
	}
	await openTab(page);
	for (const [label, , text] of states) {
		const row = page.getByRole("listitem").filter({ has: page.getByLabel(`Name of ${label}`) });
		await expect(row).toContainText(text);
	}
	await expect(page.getByRole("link", { name: "Sign in to Amazon to resume" })).toHaveAttribute(
		"href",
		/amazon\.com/,
	);
});

test("renames in place and reverts with an error when the save fails", async ({ page }) => {
	await connectStore(page);
	await openTab(page);
	const name = page.getByLabel("Name of My Amazon");
	await name.fill("Household Amazon");
	await name.press("Enter");
	await expect(page.getByLabel("Name of Household Amazon")).toHaveValue("Household Amazon");

	await page.route("**/retail/accounts/*", (route) => route.fulfill({ status: 500, json: {} }));
	const renamed = page.getByLabel("Name of Household Amazon");
	await renamed.fill("Lost");
	await renamed.press("Enter");
	await expect(page.getByText("Could not rename the store account")).toBeVisible();
	await expect(renamed).toHaveValue("Household Amazon");
});

test("disconnects a store after a confirmation", async ({ page }) => {
	const account = await connectStore(page);
	await connectStore(page, { store: "walmart", label: "My Walmart" });
	await sendOrders(page, account, anOrder("111-1", [{ title: "Lamp", price: 2000 }]));
	await openTab(page);
	await page.getByRole("button", { name: "Actions for My Amazon" }).click();
	await page.getByRole("menuitem", { name: "Disconnect" }).click();
	await page.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click();
	await expect(page.getByText("My Amazon disconnected")).toBeVisible();
	await expect(page.getByLabel("Name of My Amazon")).toHaveCount(0);
	await expect(page.getByLabel("Name of My Walmart")).toBeVisible();
	await expect(page.getByText("No orders yet")).toBeVisible();
});

test("reports a sync, and the reason when it stops", async ({ page }) => {
	const account = await connectStore(page);
	await installExtension(page, [account], { orders: 12, applied: 9, review: 3 });
	await openTab(page);
	await page.getByRole("button", { name: "Sync now" }).click();
	await expect(page.getByText("12 orders read, 9 applied, 3 to review")).toBeVisible();

	await page.getByRole("button", { name: "Actions for My Amazon" }).click();
	await page.getByRole("menuitem", { name: "Sync older orders" }).click();
	await expect(page.locator("html")).toHaveAttribute("data-asked", /"isOlder":true/);
});

test("shows why a sync stopped", async ({ page }) => {
	const account = await connectStore(page);
	await installExtension(page, [account], {
		orders: 0,
		applied: 0,
		review: 0,
		problem: "signed_out",
		message: "Sign in to Amazon to resume",
	});
	await openTab(page);
	await page.getByRole("button", { name: "Sync now" }).click();
	await expect(page.getByText("Sign in to Amazon to resume")).toBeVisible();
});

test("sets Categories, applies the order, and undoes it from the toast", async ({ page }) => {
	const account = await connectStore(page);
	const paid = await pay(page, { cents: 5350 });
	await sendOrders(
		page,
		account,
		anOrder(
			"111-1",
			[
				{ title: "Zyx one", price: 3000 },
				{ title: "Zyx two", price: 2000 },
			],
			{ total: 5350, tax: 350 },
		),
	);
	await openTab(page);
	await expect(orders(page)).toContainText("Pick a Category for every item.");
	await orders(page).getByRole("button").click();
	const apply = drawer(page).getByRole("button", { name: "Apply", exact: true });
	await expect(apply).toBeDisabled();
	await pickCategory(page, "Zyx one", "Groceries");
	await pickCategory(page, "Zyx two", "Shopping");
	await apply.click();
	await expect(page.getByText("Order applied")).toBeVisible();
	await expect(drawer(page).getByText("Applied", { exact: true })).toBeVisible();
	expect(await partsOf(page, paid)).toEqual([
		[-3210, "Groceries"],
		[-2140, "Shopping"],
	]);

	await page.locator("[data-sonner-toast]").getByRole("button", { name: "Undo" }).click();
	await expect(page.getByText("Undone. The Transaction is back as it was.")).toBeVisible();
	await expect(drawer(page).getByText("Needs review")).toBeVisible();
	expect(await partsOf(page, paid)).toHaveLength(1);
});

test("opens another order while the first drawer is still closing", async ({ page }) => {
	const account = await connectStore(page);
	await sendOrders(page, account, anOrder("111-1", [{ title: "Desk lamp", price: 2000 }]));
	await sendOrders(page, account, anOrder("111-2", [{ title: "Backpack", price: 3000 }]));
	await openTab(page);
	await orders(page)
		.getByRole("button", { name: /Backpack/ })
		.click();
	await expect(drawer(page)).toContainText("Order 111-2");
	await page.keyboard.press("Escape");
	await orders(page)
		.getByRole("button", { name: /Desk lamp/ })
		.click();
	await expect(drawer(page)).toContainText("Order 111-1");
	await expect(drawer(page)).toBeInViewport();
});

test("says where each Category came from", async ({ page }) => {
	const account = await connectStore(page, { store: "walmart", label: "Walmart" });
	await sendOrders(
		page,
		account,
		anOrder("222-1", [
			{ title: "Whole milk", price: 400 },
			{ title: "Zyx cereal", price: 500, department: "Grocery" },
			{ title: "Zyx one", price: 600 },
		]),
	);
	await setItemCategory(page, "222-1", "Zyx one", "Shopping");
	await openTab(page);
	await orders(page).getByRole("button").click();
	const row = (title: string) => drawer(page).getByRole("listitem").filter({ hasText: title });
	await expect(row("Whole milk")).toContainText("AI");
	await expect(row("Zyx cereal")).toContainText("Department");
	await expect(row("Zyx one")).toContainText("You");
});

test("reverts an item's Category with an error when the save fails", async ({ page }) => {
	const account = await connectStore(page);
	await sendOrders(page, account, anOrder("111-1", [{ title: "Whole milk", price: 400 }]));
	await openTab(page);
	await orders(page).getByRole("button").click();
	await page.route("**/retail/items/*", (route) => route.fulfill({ status: 500, json: {} }));
	await pickCategory(page, "Whole milk", "Shopping");
	await expect(page.getByText("Could not save the Category")).toBeVisible();
	await expect(page.getByRole("combobox", { name: "Category for Whole milk" })).toContainText(
		"Groceries",
	);
});

test("asks for the Transaction when several fit", async ({ page }) => {
	const account = await connectStore(page);
	await pay(page, { cents: 4000, name: "AMAZON ONE" });
	await pay(page, { cents: 4000, name: "AMAZON TWO" });
	await sendOrders(page, account, anOrder("111-1", [{ title: "Whole milk", price: 4000 }]));
	await openTab(page);
	await orders(page).getByRole("button").click();
	await page.getByRole("combobox", { name: "Transaction" }).click();
	await page.getByRole("option", { name: /AMAZON TWO/ }).click();
	await drawer(page).getByRole("button", { name: "Apply", exact: true }).click();
	await expect(page.getByText("Order applied")).toBeVisible();
	await expect(drawer(page).getByRole("button", { name: /AMAZON TWO/ })).toBeVisible();
});

test("asks for the items when a partial charge is unclear", async ({ page }) => {
	const account = await connectStore(page);
	const paid = await pay(page, { cents: 1000 });
	await sendOrders(
		page,
		account,
		anOrder(
			"111-1",
			[
				{ title: "Whole milk", price: 1000, shipment: "a" },
				{ title: "Desk lamp", price: 1000, shipment: "b" },
			],
			{ charges: [{ amount: 1000, covers: "unknown" }] },
		),
	);
	await openTab(page);
	await orders(page).getByRole("button").click();
	const apply = drawer(page).getByRole("button", { name: "Apply", exact: true });
	await expect(apply).toBeDisabled();
	await drawer(page).getByRole("checkbox", { name: "Desk lamp" }).click();
	await apply.click();
	await expect(page.getByText("Order applied")).toBeVisible();
	expect(await partsOf(page, paid)).toEqual([[-1000, "Shopping"]]);
});

test("confirms before replacing a Category set by hand", async ({ page }) => {
	const account = await connectStore(page);
	const paid = await pay(page, { cents: 4000 });
	expect(
		(
			await page.request.patch(`${API}/transactions/${paid}`, {
				data: { categoryId: await categoryId(page, "Dining") },
			})
		).ok(),
	).toBe(true);
	await sendOrders(page, account, anOrder("111-1", [{ title: "Whole milk", price: 4000 }]));
	await openTab(page);
	await expect(orders(page)).toContainText("Already categorized by you");
	await orders(page).getByRole("button").click();
	const apply = page.getByRole("button", { name: "Apply", exact: true });
	await apply.click();
	await page.getByRole("button", { name: "Cancel" }).click();
	expect(await partsOf(page, paid)).toEqual([[-4000, "Dining"]]);
	await apply.click();
	await page.getByRole("button", { name: "Replace" }).click();
	await expect(page.getByText("Order applied")).toBeVisible();
	expect(await partsOf(page, paid)).toEqual([[-4000, "Groceries"]]);
});

test("applies every ready order and says how many are left", async ({ page }) => {
	const account = await connectStore(page);
	await sendOrders(page, account, anOrder("111-1", [{ title: "Zyx one", price: 4000 }]));
	await sendOrders(page, account, anOrder("111-2", [{ title: "Zyx two", price: 2500 }]));
	await pay(page, { cents: 4000 });
	await pay(page, { cents: 2500 });
	await setItemCategory(page, "111-1", "Zyx one", "Shopping");
	await openTab(page);
	await page.getByRole("button", { name: "Apply all" }).click();
	await expect(page.getByText("1 applied, 1 left to review")).toBeVisible();
	expect((await getCharge(page, "111-1")).status).toBe("applied");
});

test("lists the items bought in the Transaction drawer, by part", async ({ page }) => {
	const account = await connectStore(page);
	await pay(page, { cents: 6000 });
	await sendOrders(
		page,
		account,
		anOrder("111-1", [
			{ title: "Whole milk", price: 4000 },
			{ title: "Desk lamp", price: 2000 },
		]),
	);
	await openTab(page);
	await orders(page).getByRole("button").click();
	await drawer(page)
		.getByRole("button", { name: /AMAZON MKTPL/ })
		.click();
	await expect(page.getByRole("list", { name: "Groceries items" })).toContainText(
		"Whole milk$40.00",
	);
	await expect(page.getByRole("list", { name: "Shopping items" })).toContainText("Desk lamp$20.00");
	await expect(page.getByRole("link", { name: /Amazon order from/ })).toHaveAttribute(
		"href",
		/111-1/,
	);
});

test("shows an error with a retry when orders do not load", async ({ page }) => {
	await connectStore(page);
	await page.route("**/retail/orders*", (route) => route.fulfill({ status: 500, json: {} }));
	await openTab(page);
	await expect(page.getByText("Could not load your orders.")).toBeVisible();
	await page.unroute("**/retail/orders*");
	await page.getByRole("button", { name: "Try again" }).click();
	await expect(page.getByText("No orders yet")).toBeVisible();
});
