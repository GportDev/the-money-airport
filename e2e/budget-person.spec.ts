import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { addTransaction, categoryId, createAccount, dataOf, todayUtc } from "./helpers/books";
import { addPerson, newLogin, ownPerson } from "./helpers/household";
import { chooseOption } from "./helpers/select";

const API = "http://localhost:3000/api";
const [YEAR, MONTH] = todayUtc().split("-").map(Number) as [number, number];

type Row = {
	categoryName: string;
	planned: number;
	actual: number;
	personActual?: number;
	remaining: number;
};
type Budget = {
	leftToBudget: number;
	groups: { key: string; actual: number; personActual?: number; categories: Row[] }[];
	unbudgeted: Row[];
};

async function budget(page: Page, person?: string) {
	const query = person ? `&person=${person}` : "";
	return dataOf<Budget>(
		await page.request.get(`${API}/budgets?year=${YEAR}&month=${MONTH}${query}`),
	);
}

async function category(page: Page, name: string, person?: string) {
	const { groups, unbudgeted } = await budget(page, person);
	const rows = [...groups.flatMap((group) => group.categories), ...unbudgeted];
	const found = rows.find((row) => row.categoryName === name);
	if (!found) throw new Error(`No Budget row ${name}`);
	return found;
}

async function plan(page: Page, name: string, amount: number) {
	const month = `${todayUtc().slice(0, 7)}-01`;
	const data = { categoryId: await categoryId(page, name), month, amount };
	await dataOf(await page.request.post(`${API}/budgets`, { data }), 201);
}

function picker(page: Page) {
	return page.getByRole("combobox", { name: "View by person" });
}

function categoryRow(page: Page, name: string) {
	return page
		.getByRole("main")
		.getByRole("listitem")
		.filter({ has: page.getByRole("textbox", { name: `${name} planned` }) });
}

/** Groceries: $600 planned, $180 Ana's, $200 Gabriel's, $40 Shared. */
async function seedGroceries(page: Page) {
	const bankAccountId = await createAccount(page, { name: "Checking", currentBalance: 900_00 });
	const ana = await addPerson(page, "Ana");
	const gabriel = await ownPerson(page);
	await plan(page, "Groceries", 600_00);
	const spend = (name: string, amount: number, personId: string | null) =>
		addTransaction(page, { name, amount: -amount, personId, bankAccountId });
	const market = await spend("Ana Market", 180_00, ana.id);
	await spend("Gabriel Market", 200_00, gabriel.id);
	await spend("Corner Market", 40_00, null);
	return { ana, gabriel, market };
}

test("a person's actual sits next to the household's, against the household plan", async ({
	page,
}) => {
	const { ana, gabriel } = await seedGroceries(page);
	expect(await category(page, "Groceries", ana.id)).toMatchObject({
		planned: 600_00,
		actual: 420_00,
		personActual: 180_00,
		remaining: 180_00,
	});
	const parts = await Promise.all(
		[ana.id, gabriel.id, "shared"].map((person) => category(page, "Groceries", person)),
	);
	expect(parts.map((row) => row.personActual)).toEqual([180_00, 200_00, 40_00]);
	expect(await category(page, "Groceries")).not.toHaveProperty("personActual");

	await page.goto("/budget");
	const row = categoryRow(page, "Groceries");
	await expect(row).toContainText("$420.00");
	await expect(row).not.toContainText("household");

	await chooseOption(page, picker(page), "Ana");
	await expect(row).toContainText("$180.00 of $420.00 household");
	await expect(row.getByRole("textbox", { name: "Groceries planned" })).toHaveValue("$600.00");
	await expect(page.getByText("Ana spent", { exact: true })).toBeVisible();
	await expect(page.getByText("Ana received", { exact: true })).toBeVisible();
	await expect(categoryRow(page, "Dining")).toContainText("$0.00 of $0.00 household");
	await expect(row.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "70");

	await page.reload();
	await expect(row).toContainText("$180.00 of $420.00 household");
	await chooseOption(page, picker(page), "Shared");
	await expect(row).toContainText("$40.00 of $420.00 household");
	await chooseOption(page, picker(page), "Everyone");
	await expect(row).not.toContainText("household");
});

test("a person's refunds count as negative, so the parts still add up", async ({ page }) => {
	const { ana, gabriel } = await seedGroceries(page);
	await addTransaction(page, { name: "Returned pan", amount: 200_00, personId: ana.id });
	const rows = await Promise.all(
		[ana.id, gabriel.id, "shared"].map((person) => category(page, "Groceries", person)),
	);
	const parts = rows.map((row) => row.personActual ?? 0);
	expect(parts).toEqual([-20_00, 200_00, 40_00]);
	expect(rows[0]?.actual).toBe(parts.reduce((sum, part) => sum + part, 0));
});

test("a row over plan stays over plan for whoever is picked", async ({ page }) => {
	const { gabriel } = await seedGroceries(page);
	await addTransaction(page, { name: "Feast", amount: -300_00, personId: gabriel.id });
	await page.goto("/budget");
	await chooseOption(page, picker(page), "Ana");
	const row = categoryRow(page, "Groceries");
	await expect(row).toContainText("$180.00 of $720.00 household");
	await expect(row).toContainText("-$120.00");
});

test("opening a Category lists only the picked person's Transactions", async ({ page }) => {
	await seedGroceries(page);
	await page.goto("/budget");
	await chooseOption(page, picker(page), "Ana");
	await categoryRow(page, "Groceries")
		.getByRole("button", { name: /^Groceries/ })
		.first()
		.click();
	const drawer = page.getByRole("dialog", { name: "Groceries" });
	await expect(drawer.getByText("Ana Market")).toBeVisible();
	await expect(drawer.getByText(/Gabriel Market|Corner Market/)).toHaveCount(0);
});

test("a planned amount set in a person's view is the household's", async ({ page }) => {
	const { ana } = await seedGroceries(page);
	await page.goto(`/budget?person=${ana.id}`);
	const planned = categoryRow(page, "Groceries").getByRole("textbox", {
		name: "Groceries planned",
	});
	await planned.click();
	await planned.fill("700");
	const saved = page.waitForResponse(
		(res) => res.url().endsWith("/budgets") && res.request().method() === "POST",
	);
	await planned.press("Enter");
	expect((await saved).status()).toBe(201);
	expect((await category(page, "Groceries")).planned).toBe(700_00);
	await expect(categoryRow(page, "Groceries")).toContainText("$180.00 of $420.00 household");
});

test("a Transaction in a group counts under the group for the person too", async ({ page }) => {
	const { ana, market } = await seedGroceries(page);
	const travel = await dataOf<{ id: string }>(
		await page.request.post(`${API}/categories`, { data: { name: "Lisbon trip", isGroup: true } }),
		201,
	);
	await dataOf(
		await page.request.patch(`${API}/transactions/${market}`, { data: { groupId: travel.id } }),
	);
	expect((await category(page, "Lisbon trip", ana.id)).personActual).toBe(180_00);
	expect((await category(page, "Groceries", ana.id)).personActual).toBe(0);
});

test("Recurring hides the picker, and All lines brings the choice back", async ({ page }) => {
	const { ana } = await seedGroceries(page);
	const linesUrl = `${API}/budgets/lines?year=${YEAR}&month=${MONTH}`;
	const before = await dataOf(await page.request.get(linesUrl));
	await page.goto(`/budget?person=${ana.id}`);
	await expect(picker(page)).toHaveText("Ana");
	await page.getByRole("radio", { name: "Recurring" }).click();
	await expect(page).toHaveURL(/filter=recurring/);
	await expect(picker(page)).toHaveCount(0);
	await page.getByRole("radio", { name: "All lines" }).click();
	await expect(picker(page)).toHaveText("Ana");
	expect(await dataOf(await page.request.get(linesUrl))).toEqual(before);
});

test("a month change keeps the picked person", async ({ page }) => {
	const { ana } = await seedGroceries(page);
	await page.goto(`/budget?person=${ana.id}`);
	await page.getByRole("button", { name: "Previous month" }).click();
	await expect(page).toHaveURL(/month=/);
	await expect(page).toHaveURL(new RegExp(`person=${ana.id}`));
	await expect(picker(page)).toHaveText("Ana");
});

test("the Dashboard Budget widget shows the person's part of the household's spending", async ({
	page,
}) => {
	const { ana } = await seedGroceries(page);
	await page.goto("/");
	const widget = page.getByRole("region", { name: "Budget", exact: true });
	await expect(widget).toContainText("$420.00 of $600.00");
	await expect(widget).not.toContainText("household");
	await chooseOption(page, picker(page), "Ana");
	await expect(page).toHaveURL(new RegExp(`person=${ana.id}`));
	await expect(widget).toContainText("$180.00 of $420.00 household");
	await expect(widget.getByRole("progressbar", { name: /^Flexible/ })).toHaveAttribute(
		"aria-valuenow",
		"70",
	);
});

test("another household's person is a 404", async ({ page, browser }) => {
	const { page: bob } = await newLogin(browser, "Bob");
	const theirs = await ownPerson(bob);
	const res = await page.request.get(
		`${API}/budgets?year=${YEAR}&month=${MONTH}&person=${theirs.id}`,
	);
	expect(res.status()).toBe(404);
	await bob.context().close();
});
