import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import {
	addTransaction,
	connectFakeBank,
	dataOf,
	editTransaction,
	getTransaction,
	listTransactions,
	todayUtc,
	transactionNamed,
} from "./helpers/books";
import { addPerson, getHousehold, ownPerson } from "./helpers/household";
import { chooseOption } from "./helpers/select";

const API = "http://localhost:3000/api";

function feed(page: Page) {
	return page.getByRole("list", { name: "Transactions" });
}

function feedRow(page: Page, name: RegExp) {
	return feed(page).getByRole("button", { name });
}

/** Clicks the row clear of its Category picker, which sits over the row's middle. */
async function openRow(page: Page, name: RegExp) {
	await feedRow(page, name).click({ position: { x: 60, y: 12 } });
}

function bulkMark(page: Page, transactionIds: string[], personId: string | null) {
	return page.request.patch(`${API}/transactions/bulk-person`, {
		data: { transactionIds, personId },
	});
}

test("with one person nothing offers a Person", async ({ page }) => {
	const own = await ownPerson(page);
	await addTransaction(page, { name: "Corner Market", amount: -1000, personId: own.id });
	await page.goto("/transactions");
	await expect(feedRow(page, /^Corner Market/)).toBeVisible();
	await expect(feedRow(page, /Marked to/)).toHaveCount(0);

	await openRow(page, /^Corner Market/);
	const drawer = page.getByRole("dialog");
	await expect(drawer.getByLabel("Category", { exact: true })).toBeVisible();
	await expect(drawer.getByLabel("Person")).toHaveCount(0);
	await page.keyboard.press("Escape");
	await expect(drawer).toHaveCount(0);

	await feed(page).getByRole("button", { name: "Split transaction" }).click();
	await expect(drawer.getByLabel("Part 1 amount")).toBeVisible();
	await expect(drawer.getByLabel("Part 1 person")).toHaveCount(0);
	await drawer.getByRole("button", { name: "Cancel" }).click();
	await expect(drawer).toHaveCount(0);

	await page.getByRole("button", { name: "Add", exact: true }).click();
	await expect(drawer.getByLabel("Amount")).toBeVisible();
	await expect(drawer.getByLabel("Person")).toHaveCount(0);
});

test("a Transaction starts Shared and is marked from its drawer", async ({ page }) => {
	await addPerson(page, "Ana");
	const id = await addTransaction(page, { name: "Corner Market", amount: -1000 });
	await page.goto("/transactions");
	await expect(feedRow(page, /Marked to/)).toHaveCount(0);
	await openRow(page, /^Corner Market/);
	const person = page.getByRole("dialog").getByLabel("Person");
	await expect(person).toHaveText("Shared");
	await chooseOption(page, person, "Ana");
	await expect(person).toHaveText("Ana");
	await expect.poll(async () => (await getTransaction(page, id)).person?.name).toBe("Ana");

	await page.reload();
	await expect(feedRow(page, /Marked to Ana/)).toBeVisible();
	await openRow(page, /^Corner Market/);
	await chooseOption(page, person, "Shared");
	await expect.poll(async () => (await getTransaction(page, id)).person).toBeNull();
	await page.keyboard.press("Escape");
	await expect(feedRow(page, /Marked to/)).toHaveCount(0);
});

test("a failed mark goes back and shows the API message", async ({ page }) => {
	await addPerson(page, "Ana");
	const id = await addTransaction(page, { name: "Corner Market", amount: -1000 });
	await page.goto("/transactions");
	await openRow(page, /^Corner Market/);
	await page.route(`**/api/transactions/${id}`, (route) =>
		route.request().method() === "PATCH"
			? route.fulfill({ status: 400, json: { message: "Person not found" } })
			: route.fallback(),
	);
	const person = page.getByRole("dialog").getByLabel("Person");
	await chooseOption(page, person, "Ana");
	await expect(page.getByText("Person not found")).toBeVisible();
	await expect(person).toHaveText("Shared");
});

test("the add form marks the new Transaction", async ({ page }) => {
	await addPerson(page, "Ana");
	await page.goto("/transactions");
	await page.getByRole("button", { name: "Add transaction" }).first().click();
	const form = page.getByRole("dialog");
	await form.getByLabel("Name").fill("School books");
	await form.getByLabel("Amount").fill("25");
	await expect(form.getByLabel("Person")).toHaveText("Shared");
	await chooseOption(page, form.getByLabel("Person"), "Ana");
	await form.getByRole("button", { name: "Add transaction" }).click();
	await expect(feedRow(page, /School books.*Marked to Ana/)).toBeVisible();
});

test("bulk edit marks every selected Transaction and leaves Categories alone", async ({ page }) => {
	await addPerson(page, "Ana");
	const categories = ["Groceries", "Dining", "Shopping"];
	for (const category of categories) {
		await addTransaction(page, { name: `${category} buy`, amount: -1000, category });
	}
	await page.goto("/transactions");
	await page.getByRole("button", { name: "Edit multiple" }).click();
	for (const category of categories) await openRow(page, new RegExp(`^${category} buy`));
	await page.getByRole("button", { name: "Edit 3" }).click();
	const drawer = page.getByRole("dialog");
	await expect(drawer.getByLabel("Person")).toHaveText("Keep as is");
	await chooseOption(page, drawer.getByLabel("Person"), "Ana");
	await drawer.getByRole("button", { name: "Apply" }).click();
	await expect(drawer).toHaveCount(0);
	await expect(feedRow(page, /Marked to Ana/)).toHaveCount(3);
	for (const row of await listTransactions(page)) {
		expect(row.name).toBe(`${row.category?.name} buy`);
		expect(row.group).toBeNull();
	}
});

test("split parts start with the original's person, keep their own, and fold back to the first", async ({
	page,
}) => {
	const ana = await addPerson(page, "Ana");
	const id = await addTransaction(page, { name: "Big shop", amount: -6000, personId: ana.id });
	await page.goto("/transactions");
	await feed(page).getByRole("button", { name: "Split transaction" }).click();
	const dialog = page.getByRole("dialog", { name: "Split transaction" });
	await expect(dialog.getByLabel("Part 1 person")).toHaveText("Ana");
	await expect(dialog.getByLabel("Part 2 person")).toHaveText("Ana");
	await dialog.getByLabel("Part 1 amount").fill("30");
	await dialog.getByLabel("Part 2 amount").fill("30");
	await dialog.getByRole("combobox", { name: "Part 2 category" }).click();
	await page.getByRole("combobox", { name: "Search categories" }).fill("Groceries");
	await page.getByRole("option", { name: "Groceries" }).click();
	await chooseOption(page, dialog.getByLabel("Part 2 person"), "Gabriel");
	await dialog.getByRole("button", { name: "Save split" }).click();
	await expect(dialog).toHaveCount(0);

	await page.reload();
	await expect(feedRow(page, /Big shop.*Marked to Ana/)).toBeVisible();
	await expect(feedRow(page, /Big shop.*Marked to Gabriel/)).toBeVisible();
	const { split } = await getTransaction(page, id);
	expect(split?.parts.map((part) => [part.amount, part.person?.name])).toEqual([
		[-3000, "Ana"],
		[-3000, "Gabriel"],
	]);

	await page.request.delete(`${API}/transactions/${id}/split`);
	const whole = await getTransaction(page, id);
	expect(whole.amount).toBe(-6000);
	expect(whole.person?.name).toBe("Ana");
});

test("a posted Transaction keeps the person of the pending one it replaces", async ({ page }) => {
	const ana = await addPerson(page, "Ana");
	const itemId = await connectFakeBank(page);
	const pending = await transactionNamed(page, "Amazon");
	expect(pending.pending).toBe(true);
	expect((await editTransaction(page, pending.id, { personId: ana.id })).status()).toBe(200);
	expect((await page.request.post(`${API}/plaid/sync/${itemId}`)).status()).toBe(200);
	const posted = await transactionNamed(page, "Amazon");
	expect(posted.pending).toBe(false);
	expect(posted.person?.name).toBe("Ana");
});

test("a refund takes its expense's person and follows it until unlinked", async ({ page }) => {
	const ana = await addPerson(page, "Ana");
	const own = await ownPerson(page);
	const expense = await addTransaction(page, { name: "Shoes", amount: -8000, personId: ana.id });
	const refund = await addTransaction(page, { name: "Shoes back", amount: 8000 });
	const link = `${API}/transactions/${refund}/refund`;
	expect((await page.request.put(link, { data: { originalId: expense } })).status()).toBe(200);
	expect((await getTransaction(page, refund)).person?.name).toBe("Ana");

	await editTransaction(page, expense, { personId: own.id });
	expect((await getTransaction(page, refund)).person?.name).toBe("Gabriel");

	const { updated } = await dataOf<{ updated: number }>(await bulkMark(page, [expense], ana.id));
	expect(updated).toBe(1);
	expect((await getTransaction(page, refund)).person?.name).toBe("Ana");

	await page.request.delete(link);
	await editTransaction(page, expense, { personId: own.id });
	expect((await getTransaction(page, refund)).person?.name).toBe("Ana");
});

test("deleting a person says how many Transactions become Shared and keeps them", async ({
	page,
}) => {
	const ana = await addPerson(page, "Ana");
	await addTransaction(page, { name: "Bus pass", amount: -1000, personId: ana.id });
	await addTransaction(page, { name: "Train pass", amount: -1000, personId: ana.id });
	await page.goto("/settings");
	await page.getByRole("button", { name: "Delete Ana" }).click();
	const dialog = page.getByRole("alertdialog", { name: "Delete Ana?" });
	await expect(dialog).toContainText("2 Transactions marked to Ana become Shared.");
	await dialog.getByRole("button", { name: "Delete" }).click();
	await expect(page.getByText("Ana deleted")).toBeVisible();
	const rows = await listTransactions(page);
	expect(rows.map((row) => row.person)).toEqual([null, null]);
});

test("the CSV export ends each row with its person", async ({ page }) => {
	const ana = await addPerson(page, "Ana");
	await addTransaction(page, { name: "Bus pass", amount: -1000, personId: ana.id });
	await addTransaction(page, { name: "Rent", amount: -1000 });
	const csv = await (await page.request.get(`${API}/export/transactions`)).text();
	const [header, ...rows] = csv.trimEnd().split(/\r?\n/);
	expect(header?.split(",").at(-1)).toBe("Person");
	expect(
		rows
			.find((row) => row.includes("Bus pass"))
			?.split(",")
			.at(-1),
	).toBe("Ana");
	expect(
		rows
			.find((row) => row.includes("Rent"))
			?.split(",")
			.at(-1),
	).toBe("");
});

test("marking changes no Budget or Reports total", async ({ page }) => {
	const ana = await addPerson(page, "Ana");
	const ids = [
		await addTransaction(page, { name: "Market", amount: -3000 }),
		await addTransaction(page, { name: "Bistro", amount: -2000, category: "Dining" }),
	];
	const [year, month] = todayUtc().split("-");
	const totals = async () => [
		await dataOf(await page.request.get(`${API}/budgets?year=${year}&month=${Number(month)}`)),
		await dataOf(
			await page.request.get(
				`${API}/reports/spending-by-category?dateFrom=${year}-${month}-01&dateTo=${todayUtc()}`,
			),
		),
	];
	const before = await totals();
	expect((await bulkMark(page, ids, ana.id)).status()).toBe(200);
	expect(await totals()).toEqual(before);
});

test("a person from another household is refused and changes nothing", async ({
	page,
	browser,
}) => {
	await addPerson(page, "Ana");
	const id = await addTransaction(page, { name: "Corner Market", amount: -6000 });
	const context = await browser.newContext({ baseURL: "http://localhost:5173" });
	const other = await context.newPage();
	await signUp(other, { name: "Bob" });
	const stranger = await addPerson(other, "Stranger");

	expect((await editTransaction(page, id, { personId: stranger.id })).status()).toBe(400);
	expect((await bulkMark(page, [id], stranger.id)).status()).toBe(400);
	const { category } = await getTransaction(page, id);
	const split = await page.request.put(`${API}/transactions/${id}/split`, {
		data: {
			parts: [
				{ categoryId: category?.id, amount: -3000 },
				{ categoryId: category?.id, amount: -3000, personId: stranger.id },
			],
		},
	});
	expect(split.status()).toBe(400);
	const unchanged = await getTransaction(page, id);
	expect(unchanged.person).toBeNull();
	expect(unchanged.split).toBeNull();

	expect((await editTransaction(other, id, { personId: stranger.id })).status()).toBe(404);
	const bulk = await dataOf<{ updated: number }>(await bulkMark(other, [id], stranger.id));
	expect(bulk.updated).toBe(0);
	expect((await getTransaction(page, id)).person).toBeNull();
	expect((await getHousehold(page)).people.map((person) => person.transactionCount)).toEqual([
		0, 0,
	]);
	await context.close();
});
