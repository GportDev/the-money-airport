import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import { publishRates } from "./helpers/fx";
import { daysAgo } from "./helpers/snapshots";

const API = "http://localhost:3000/api";
/** The fake rate source publishes nothing for it. */
const NO_RATE = "ARS";
const NOTICE = `Left out of totals (no exchange rate into USD): ${NO_RATE}.`;

async function get<T>(page: Page, path: string) {
	const res = await page.request.get(`${API}${path}`);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: T }).data;
}

async function post<T>(page: Page, path: string, data: Record<string, unknown>) {
	const res = await page.request.post(`${API}${path}`, { data });
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: T }).data;
}

async function addAccount(page: Page, isoCurrencyCode: string, currentBalance: number) {
	const account = await post<{ id: string }>(page, "/accounts", {
		name: `${isoCurrencyCode} cash`,
		type: "checking",
		displayGroup: "cash",
		currentBalance,
		isoCurrencyCode,
	});
	return account.id;
}

async function categoryId(page: Page, name: string) {
	const categories = await get<{ id: string; name: string }[]>(page, "/categories");
	return categories.find((row) => row.name === name)?.id;
}

function lastMonth() {
	const now = new Date();
	const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
	const ym = date.toISOString().slice(0, 7);
	const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
	return {
		year: date.getUTCFullYear(),
		month: date.getUTCMonth() + 1,
		on: (day: number) => `${ym}-${String(day).padStart(2, "0")}`,
		end: lastDay.toISOString().slice(0, 10),
	};
}

type Section = {
	key: string;
	rows: {
		name: string;
		unconverted: { currency: string; typicalMonthly: number } | null;
		typicalMonthly: number;
		cells: Record<string, { plan: number; actual: number | null }>;
	}[];
};

async function yearRow(page: Page, year: number, name: string) {
	const sections = await get<Section[]>(page, `/forecast/sections?year=${year}`);
	return sections.flatMap((section) => section.rows).find((row) => row.name === name);
}

async function addRecurring(page: Page, bankAccountId: string, amount: number) {
	return post<{ id: string }>(page, "/recurring", {
		merchantName: "Streaming",
		amount,
		cadence: "monthly",
		nextDate: daysAgo(0),
		bankAccountId,
	});
}

test("Budget, Reports, and Forecast Year convert each Transaction at its own date", async ({
	page,
}) => {
	const at = lastMonth();
	publishRates("INR", "BRL", { [at.on(5)]: 5, [at.on(20)]: 6.25 });
	await page.request.patch(`${API}/settings`, { data: { currency: "INR" } });
	const bankAccountId = await addAccount(page, "BRL", 0);
	const groceries = await categoryId(page, "Groceries");
	await post(page, "/budgets", { categoryId: groceries, month: at.on(1), amount: 50_000 });
	for (const day of [5, 20]) {
		await post(page, "/transactions", {
			name: "Market",
			amount: -100_000,
			date: at.on(day),
			bankAccountId,
			categoryId: groceries,
		});
	}

	const budget = await get<{
		groups: { categories: { categoryName: string; actual: number }[] }[];
	}>(page, `/budgets?year=${at.year}&month=${at.month}`);
	const budgetRow = budget.groups
		.flatMap((group) => group.categories)
		.find((row) => row.categoryName === "Groceries");
	expect(budgetRow?.actual).toBe(36_000);

	const report = await get<{ categories: { categoryName: string; total: number }[] }>(
		page,
		`/reports/spending-by-category?dateFrom=${at.on(1)}&dateTo=${at.end}`,
	);
	expect(report.categories.find((row) => row.categoryName === "Groceries")?.total).toBe(36_000);

	const planned = await yearRow(page, at.year, "Groceries");
	expect(planned?.cells[at.month]?.actual).toBe(36_000);
});

test("a Recurring line's Actual uses the rate of each charge", async ({ page }) => {
	const at = lastMonth();
	publishRates("KRW", "BRL", { [at.on(5)]: 5, [at.on(20)]: 6.25 });
	await page.request.patch(`${API}/settings`, { data: { currency: "KRW" } });
	const bankAccountId = await addAccount(page, "BRL", 0);
	await addRecurring(page, bankAccountId, 50_000);
	for (const day of [5, 20]) {
		await post(page, "/transactions", {
			name: "Streaming",
			amount: -50_000,
			date: at.on(day),
			bankAccountId,
		});
	}
	const row = await yearRow(page, at.year, "Streaming");
	expect(row?.cells[at.month]?.actual).toBe(18_000);
});

test("a Recurring line with no rate stays in its own currency and out of Base totals", async ({
	page,
}) => {
	const bankAccountId = await addAccount(page, NO_RATE, 0);
	await addRecurring(page, bankAccountId, 50_000);
	const month = await get<{ remainingDue: number; omittedCurrencies: string[] }>(
		page,
		"/recurring",
	);
	expect(month).toMatchObject({ remainingDue: 0, omittedCurrencies: [NO_RATE] });
	const row = await yearRow(page, new Date().getUTCFullYear(), "Streaming");
	expect(row).toMatchObject({ typicalMonthly: 0, unconverted: { currency: NO_RATE } });

	await page.goto("/budget?filter=recurring");
	await expect(page.getByText(NOTICE)).toHaveCount(1);
	await expect(page.getByRole("button", { name: /Streaming.*ARS\s500\.00/ })).toBeVisible();

	await page.goto("/forecast?tab=year");
	await expect(page.getByText(NOTICE)).toBeVisible();
	await expect(page.getByRole("button", { name: /Streaming.*ARS\s500\.00/ })).toBeVisible();
});

test("Accounts names the currency net worth leaves out", async ({ page }) => {
	await addAccount(page, NO_RATE, 100_000);
	await addAccount(page, "USD", 25_000);
	await page.goto("/accounts");
	await expect(page.getByText(NOTICE)).toBeVisible();
	await expect(page.getByRole("region", { name: "Net worth" }).getByText("$250.00")).toBeVisible();
});

test("a Goal counts only the accounts it can convert and names the other currency", async ({
	page,
}) => {
	const usd = await addAccount(page, "USD", 25_000);
	const other = await addAccount(page, NO_RATE, 100_000);
	const goal = await post<{ id: string }>(page, "/goals", {
		name: "Trip",
		type: "save_up",
		targetAmount: 100_000,
	});
	await page.request.put(`${API}/goals/${goal.id}/accounts`, {
		data: { bankAccountIds: [usd, other] },
	});
	const list = await get<{ totalCurrent: number }>(page, "/goals");
	expect(list.totalCurrent).toBe(25_000);
	await page.goto("/goals");
	await expect(page.getByText(NOTICE)).toBeVisible();
});

test("the accounts export names the currency left out of its totals", async ({ page }) => {
	await addAccount(page, NO_RATE, 100_000);
	const res = await page.request.get(`${API}/export/accounts`);
	expect((await res.text()).trimEnd().split(/\r?\n/).at(-1)).toBe(
		`Left out of totals (no exchange rate into USD): ${NO_RATE}`,
	);
});

test("no notice shows with only Base currency accounts, even when another User has one", async ({
	page,
	browser,
}) => {
	const other = await browser.newPage();
	await signUp(other);
	const foreign = await addAccount(other, NO_RATE, 100_000);
	await addRecurring(other, foreign, 50_000);
	await other.close();

	const own = await addAccount(page, "USD", 25_000);
	await addRecurring(page, own, 1_500);
	expect(await get(page, "/accounts/net-worth")).not.toHaveProperty("omittedCurrencies");
	const year = new Date().getUTCFullYear();
	for (const path of ["/goals", "/recurring", `/forecast/summary?year=${year}`]) {
		expect(await get(page, path)).toMatchObject({ omittedCurrencies: [] });
	}
	expect(await (await page.request.get(`${API}/export/accounts`)).text()).not.toContain("Left out");
	for (const path of ["/accounts", "/goals", "/budget?filter=recurring", "/forecast?tab=year"]) {
		await page.goto(path);
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
		await expect(page.getByText(/Left out of totals/)).toHaveCount(0);
	}
});
