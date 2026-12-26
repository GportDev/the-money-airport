import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
	addTransaction,
	createAccount,
	dataOf,
	editTransaction,
	getTransaction,
	listTransactions,
	todayUtc,
} from "./helpers/books";
import { addPerson, newLogin, ownPerson } from "./helpers/household";
import { chooseOption } from "./helpers/select";

const API = "http://localhost:3000/api";
const PAGES = ["/transactions", "/reports", "/"];

type CategoryTotal = { categoryName: string; total: number };
type Months = { months: { income: number; expenses: number }[] };

function thisMonth() {
	const today = todayUtc();
	return `dateFrom=${today.slice(0, 7)}-01&dateTo=${today}`;
}

function picker(page: Page) {
	return page.getByRole("combobox", { name: "View by person" });
}

function feedRow(page: Page, name: RegExp) {
	return page.getByRole("list", { name: "Transactions" }).getByRole("button", { name });
}

function widget(page: Page, name: string) {
	return page.getByRole("region", { name, exact: true });
}

/** $30 for Ana and $20 for Gabriel in Groceries, $10 Shared in Dining. */
async function seedSpending(page: Page) {
	const bankAccountId = await createAccount(page, { name: "Checking", currentBalance: 500_00 });
	const ana = await addPerson(page, "Ana");
	const gabriel = await ownPerson(page);
	const add = (name: string, amount: number, personId: string | null, category = "Groceries") =>
		addTransaction(page, { name, amount, personId, category, bankAccountId });
	const market = await add("Ana Market", -30_00, ana.id);
	await add("Gabriel Market", -20_00, gabriel.id);
	await add("Bistro", -10_00, null, "Dining");
	return { ana, gabriel, market, bankAccountId };
}

async function spending(page: Page, person?: string) {
	const query = person ? `&person=${person}` : "";
	const url = `${API}/reports/spending-by-category?${thisMonth()}${query}`;
	const { categories } = await dataOf<{ categories: CategoryTotal[] }>(await page.request.get(url));
	return categories.reduce((sum, row) => sum + row.total, 0);
}

async function incomeAndExpenses(page: Page, person?: string) {
	const query = person ? `&person=${person}` : "";
	const url = `${API}/reports/income-vs-expenses?${thisMonth()}${query}`;
	const { months } = await dataOf<Months>(await page.request.get(url));
	return {
		income: months.reduce((sum, month) => sum + month.income, 0),
		expenses: months.reduce((sum, month) => sum + month.expenses, 0),
	};
}

test("with one person no page shows the picker", async ({ page }) => {
	await createAccount(page, { name: "Checking" });
	await addTransaction(page, { name: "Market", amount: -5_00 });
	await page.goto("/transactions");
	await expect(feedRow(page, /^Market/)).toBeVisible();
	await expect(picker(page)).toHaveCount(0);
	await page.goto("/reports");
	await expect(page.getByRole("region", { name: "Top categories" })).toBeVisible();
	await expect(picker(page)).toHaveCount(0);
	await page.goto("/");
	await expect(widget(page, "Spending")).toBeVisible();
	await expect(picker(page)).toHaveCount(0);
});

test("the feed shows one person's Transactions, or the Shared ones", async ({ page }) => {
	const { ana } = await seedSpending(page);
	await page.goto("/transactions");
	await expect(picker(page)).toHaveText("Everyone");
	await chooseOption(page, picker(page), "Ana");
	await expect(feedRow(page, /^Ana Market/)).toBeVisible();
	await expect(feedRow(page, /^Gabriel Market|^Bistro/)).toHaveCount(0);
	await expect(page).toHaveURL(new RegExp(`person=${ana.id}`));
	await expect(page.getByRole("button", { name: "Filters (1)" })).toBeVisible();

	await page.reload();
	await expect(picker(page)).toHaveText("Ana");
	await expect(feedRow(page, /^Gabriel Market/)).toHaveCount(0);

	await chooseOption(page, picker(page), "Shared");
	await expect(feedRow(page, /^Bistro/)).toBeVisible();
	await expect(feedRow(page, /Market/)).toHaveCount(0);

	await chooseOption(page, picker(page), "Everyone");
	await expect(feedRow(page, /^Gabriel Market/)).toBeVisible();
	await expect(page).not.toHaveURL(/person=/);
});

test("the person combines with search, and Clear filters resets both", async ({ page }) => {
	const { ana } = await seedSpending(page);
	await addTransaction(page, { name: "Ana Cinema", amount: -12_00, personId: ana.id });
	await page.goto(`/transactions?person=${ana.id}`);
	await expect(feedRow(page, /^Ana Cinema/)).toBeVisible();
	await page.getByRole("searchbox", { name: "Search transactions" }).fill("market");
	await expect(feedRow(page, /^Ana Cinema/)).toHaveCount(0);
	await expect(feedRow(page, /^Ana Market/)).toBeVisible();
	await expect(feedRow(page, /^Gabriel Market/)).toHaveCount(0);

	await page.getByRole("searchbox", { name: "Search transactions" }).fill("nothing like it");
	await page.getByRole("button", { name: "Clear filters" }).click();
	await expect(feedRow(page, /^Gabriel Market/)).toBeVisible();
	await expect(picker(page)).toHaveText("Everyone");
});

test("a person picked while a search is still waiting stays picked", async ({ page }) => {
	const { ana } = await seedSpending(page);
	await page.goto("/transactions");
	await expect(picker(page)).toBeVisible();
	await page.getByRole("searchbox", { name: "Search transactions" }).fill("market");
	await chooseOption(page, picker(page), "Ana");
	await expect(page).toHaveURL(/search=market/);
	await expect(page).toHaveURL(new RegExp(`person=${ana.id}`));
});

test("people plus Shared add up to Everyone in Reports", async ({ page }) => {
	const { ana, gabriel } = await seedSpending(page);
	await addTransaction(page, {
		name: "Ana's pay",
		amount: 900_00,
		category: "Salary",
		personId: ana.id,
	});
	expect(await spending(page)).toBe(60_00);
	expect(await spending(page, ana.id)).toBe(30_00);
	expect(await spending(page, gabriel.id)).toBe(20_00);
	expect(await spending(page, "shared")).toBe(10_00);
	expect(await incomeAndExpenses(page)).toEqual({ income: 900_00, expenses: 60_00 });
	expect(await incomeAndExpenses(page, ana.id)).toEqual({ income: 900_00, expenses: 30_00 });
	expect(await incomeAndExpenses(page, gabriel.id)).toEqual({ income: 0, expenses: 20_00 });
	expect(await incomeAndExpenses(page, "shared")).toEqual({ income: 0, expenses: 10_00 });
});

test("Reports follow the picker, their drawer too, and Balance history does not", async ({
	page,
}) => {
	await seedSpending(page);
	await page.goto("/reports");
	const top = page.getByRole("region", { name: "Top categories" });
	const balances = page.getByRole("region", { name: "Account balances over time" });
	await expect(top.getByRole("button", { name: /Groceries/ })).toContainText("$50.00");
	await expect(balances.getByText("Household", { exact: true })).toHaveCount(0);

	await chooseOption(page, picker(page), "Ana");
	await expect(top.getByRole("button", { name: /Groceries/ })).toContainText("$30.00");
	await expect(top.getByRole("button", { name: /Dining/ })).toHaveCount(0);
	await expect(balances.getByText("Household", { exact: true })).toBeVisible();
	await expect(balances.getByText("Checking")).toBeVisible();

	await top.getByRole("button", { name: /Groceries/ }).click();
	const drawer = page.getByRole("dialog", { name: "Groceries" });
	await expect(drawer.getByText("Ana Market")).toBeVisible();
	await expect(drawer.getByText("Gabriel Market")).toHaveCount(0);
});

test("the Dashboard follows the picker except for the household's numbers", async ({ page }) => {
	const { ana } = await seedSpending(page);
	await page.goto("/");
	const spendingWidget = widget(page, "Spending");
	const netWorth = widget(page, "Net worth");
	await expect(spendingWidget).toContainText("$60.00");
	const before = await netWorth.getByText(/^\$/).first().textContent();

	await chooseOption(page, picker(page), "Ana");
	await expect(spendingWidget).toContainText("$30.00");
	await expect(netWorth.getByText("Household", { exact: true })).toBeVisible();
	await expect(widget(page, "Recurring").getByText("Household", { exact: true })).toBeVisible();
	await expect(netWorth.getByText(/^\$/).first()).toHaveText(before ?? "");
	const recent = page.getByRole("list", { name: "Recent transactions" });
	await expect(recent.getByRole("listitem")).toHaveCount(1);
	await expect(recent).toContainText("Ana Market");

	await widget(page, "Transactions").getByRole("link", { name: "Transactions" }).click();
	await expect(page).toHaveURL(`/transactions?person=${ana.id}`);
	await expect(picker(page)).toHaveText("Ana");
	await page.getByRole("link", { name: "Dashboard" }).click();
	await expect(picker(page)).toHaveText("Everyone");
});

test("a Transfer shows in the person's feed and not in their spending", async ({ page }) => {
	const { ana } = await seedSpending(page);
	const id = await addTransaction(page, { name: "To savings", amount: -70_00, personId: ana.id });
	expect((await editTransaction(page, id, { tags: ["transfer"] })).status()).toBe(200);
	const names = (await listTransactions(page, `&person=${ana.id}`)).map((row) => row.name);
	expect(names).toContain("To savings");
	expect(await spending(page, ana.id)).toBe(30_00);
});

test("a linked refund lowers the spending of whoever the expense is marked to", async ({
	page,
}) => {
	const { ana, market, bankAccountId } = await seedSpending(page);
	const refund = await addTransaction(page, {
		name: "Ana Market",
		amount: 10_00,
		bankAccountId,
	});
	const linked = await page.request.post(`${API}/transactions/${refund}/refund`, {
		data: { originalId: market },
	});
	expect(linked.ok()).toBe(true);
	expect((await getTransaction(page, refund)).person?.id).toBe(ana.id);
	expect(await spending(page, ana.id)).toBe(20_00);
});

test("a person with nothing gets an empty state with a way back", async ({ page }) => {
	await seedSpending(page);
	const leo = await addPerson(page, "Leo");
	for (const path of PAGES) {
		await page.goto(`${path}?person=${leo.id}`);
		await expect(page.getByText("Nothing marked to Leo here.")).toBeVisible();
		await page.getByRole("button", { name: "Show everyone" }).click();
		await expect(picker(page)).toHaveText("Everyone");
		await expect(page.getByText("Nothing marked to Leo here.")).toHaveCount(0);
		await expect(page).not.toHaveURL(/person=/);
	}
});

test("another household's person is a 404, and the page falls back to Everyone", async ({
	page,
	browser,
}) => {
	await seedSpending(page);
	const { page: bob } = await newLogin(browser, "Bob");
	const theirs = await ownPerson(bob);
	const range = thisMonth();
	for (const path of [
		`/transactions?person=${theirs.id}`,
		`/reports/spending-by-category?${range}&person=${theirs.id}`,
		`/reports/top-categories?${range}&person=${theirs.id}`,
		`/reports/income-vs-expenses?${range}&person=${theirs.id}`,
		`/reports/cash-flow-trend?${range}&person=${theirs.id}`,
		`/dashboard?person=${theirs.id}`,
	]) {
		expect((await page.request.get(`${API}${path}`)).status(), path).toBe(404);
	}
	await page.goto(`/transactions?person=${theirs.id}`);
	await expect(feedRow(page, /^Gabriel Market/)).toBeVisible();
	await expect(page).not.toHaveURL(/person=/);
	await bob.context().close();
});
