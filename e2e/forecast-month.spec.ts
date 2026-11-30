import { execFileSync } from "node:child_process";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import { databaseName } from "./helpers/db";
import { seedFxRate } from "./helpers/fx";

const API = "http://localhost:3000/api";

type Line =
	| {
			source: "transaction";
			transactionId: string;
			name: string;
			amount: number;
			bankAccountId: string;
			isPending: boolean;
			categoryId: string;
			balanceAfter: number;
	  }
	| {
			source: "plan";
			kind: string;
			name: string;
			amount: number;
			sourceId: string | null;
			balanceAfter: number;
	  };
type Day = {
	date: string;
	in: number;
	out: number;
	net: number;
	balanceAfter: number;
	isProjected: boolean;
	lines: Line[];
};
type ForecastMonth = {
	openingBalance: number;
	closingBalance: number;
	series: { date: string; value: number; projected: boolean }[];
	totals: { inActual: number; inPlanned: number; outActual: number; outPlanned: number };
	days: Day[];
};

function monthAt(offset: number) {
	const now = new Date();
	const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
	return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

async function createAccount(
	page: Page,
	input: { name: string; type: string; displayGroup: string; currentBalance: number },
) {
	const res = await page.request.post(`${API}/accounts`, { data: input });
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: { id: string } }).data.id;
}

async function addTransaction(
	page: Page,
	input: { name: string; amount: number; date: string; bankAccountId: string },
	options: { isTransfer?: boolean } = {},
) {
	const res = await page.request.post(`${API}/transactions`, { data: input });
	expect(res.status()).toBe(201);
	const id = ((await res.json()) as { data: { id: string } }).data.id;
	if (options.isTransfer) {
		const tagged = await page.request.patch(`${API}/transactions/${id}`, {
			data: { tags: ["transfer"] },
		});
		expect(tagged.status()).toBe(200);
	}
	return id;
}

async function forecastMonth(page: Page, at: { year: number; month: number }) {
	const res = await page.request.get(`${API}/forecast/month?year=${at.year}&month=${at.month}`);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: ForecastMonth }).data;
}

/** The API never creates a pending row by hand; Plaid does. */
function markPending(transactionId: string) {
	if (!/^[0-9a-f-]{36}$/.test(transactionId)) throw new Error("Bad id");
	execFileSync("docker", [
		"exec",
		"money-airport-postgres",
		"psql",
		"-U",
		"money",
		"-d",
		databaseName(),
		"-c",
		`update transaction set pending = true where id = '${transactionId}';`,
	]);
}

const MARCH = { year: 2025, month: 3 };

/**
 * Checking $1,000.00 today. March 2025: salary +$2,500 (3/1), groceries −$120 (3/5), a $50
 * card payment Transfer out of checking (3/10), and $30 dinner on the card (3/10). April has
 * −$10 that still moves March balances.
 */
async function seedMarch(page: Page) {
	const checking = await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 100_000,
	});
	const card = await createAccount(page, {
		name: "Visa",
		type: "credit",
		displayGroup: "credit",
		currentBalance: 20_000,
	});
	const salary = await addTransaction(page, {
		name: "Salary",
		amount: 250_000,
		date: "2025-03-01",
		bankAccountId: checking,
	});
	await addTransaction(page, {
		name: "Groceries",
		amount: -12_000,
		date: "2025-03-05",
		bankAccountId: checking,
	});
	await addTransaction(
		page,
		{ name: "Card payment", amount: -5_000, date: "2025-03-10", bankAccountId: checking },
		{ isTransfer: true },
	);
	await addTransaction(
		page,
		{ name: "Payment received", amount: 5_000, date: "2025-03-10", bankAccountId: card },
		{ isTransfer: true },
	);
	await addTransaction(page, {
		name: "Dinner",
		amount: -3_000,
		date: "2025-03-10",
		bankAccountId: card,
	});
	await addTransaction(page, {
		name: "April coffee",
		amount: -1_000,
		date: "2025-04-02",
		bankAccountId: checking,
	});
	return { checking, card, salary };
}

test("a past month lists every Operating cash Transaction with the balance after it", async ({
	page,
}) => {
	await seedMarch(page);
	const month = await forecastMonth(page, MARCH);

	expect(month.closingBalance).toBe(101_000);
	expect(month.openingBalance).toBe(101_000 - 233_000);
	expect(month.totals).toEqual({
		inActual: 250_000,
		inPlanned: 0,
		outActual: 17_000,
		outPlanned: 0,
	});
	expect(
		month.days.map((day) => ({
			date: day.date,
			in: day.in,
			out: day.out,
			balanceAfter: day.balanceAfter,
			isProjected: day.isProjected,
			lines: day.lines.map((line) => [line.source, line.name, line.amount, line.balanceAfter]),
		})),
	).toEqual([
		{
			date: "2025-03-01",
			in: 250_000,
			out: 0,
			balanceAfter: 118_000,
			isProjected: false,
			lines: [["transaction", "Salary", 250_000, 118_000]],
		},
		{
			date: "2025-03-05",
			in: 0,
			out: 12_000,
			balanceAfter: 106_000,
			isProjected: false,
			lines: [["transaction", "Groceries", -12_000, 106_000]],
		},
		{
			date: "2025-03-10",
			in: 0,
			out: 5_000,
			balanceAfter: 101_000,
			isProjected: false,
			lines: [["transaction", "Card payment", -5_000, 101_000]],
		},
	]);
	expect(month.series.find((point) => point.date === "2025-03-05")?.value).toBe(106_000);
	expect(month.series.at(-1)).toEqual({ date: "2025-03-31", value: 101_000, projected: false });
});

test("a Transfer between two Operating cash accounts leaves the month; one to savings stays", async ({
	page,
}) => {
	const main = await createAccount(page, {
		name: "Main checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 100_000,
	});
	const bills = await createAccount(page, {
		name: "Bills checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 50_000,
	});
	const savings = await createAccount(page, {
		name: "Savings",
		type: "savings",
		displayGroup: "cash",
		currentBalance: 300_000,
	});
	await addTransaction(
		page,
		{ name: "To bills", amount: -30_000, date: "2025-03-03", bankAccountId: main },
		{ isTransfer: true },
	);
	await addTransaction(
		page,
		{ name: "From main", amount: 30_000, date: "2025-03-03", bankAccountId: bills },
		{ isTransfer: true },
	);
	await addTransaction(
		page,
		{ name: "To savings", amount: -20_000, date: "2025-03-04", bankAccountId: main },
		{ isTransfer: true },
	);
	await addTransaction(
		page,
		{ name: "From main", amount: 20_000, date: "2025-03-04", bankAccountId: savings },
		{ isTransfer: true },
	);

	const month = await forecastMonth(page, MARCH);
	expect(month.days.flatMap((day) => day.lines.map((line) => line.name))).toEqual(["To savings"]);
	expect(month.totals.outActual).toBe(20_000);
});

test("planned items after today are plan lines that count as planned", async ({ page }) => {
	await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 500_000,
	});
	const next = monthAt(1);
	const sections = (
		(await (await page.request.get(`${API}/forecast/sections?year=${next.year}`)).json()) as {
			data: { id: string; type: string }[];
		}
	).data;
	const fixed = sections.find((section) => section.type === "fixed_expense");
	const created = await page.request.post(`${API}/forecast/rows`, {
		data: { sectionId: fixed?.id, name: "Rent", dayOfMonth: 10 },
	});
	const rowId = ((await created.json()) as { data: { id: string } }).data.id;
	await page.request.put(`${API}/forecast/rows/${rowId}/amounts`, {
		data: { year: next.year, amounts: { [next.month]: 150_000 } },
	});

	const month = await forecastMonth(page, next);
	const day = month.days.find((entry) => entry.date.endsWith("-10"));
	expect(day?.isProjected).toBe(true);
	expect(day?.lines).toEqual([
		expect.objectContaining({
			source: "plan",
			kind: "fixed",
			name: "Rent",
			amount: -150_000,
			sourceId: rowId,
			balanceAfter: 350_000,
		}),
	]);
	expect(month.totals.outPlanned).toBe(150_000);
	expect(month.closingBalance).toBe(month.openingBalance - 150_000);
});

test("a month opens where the month before it closed", async ({ page }) => {
	await seedMarch(page);
	const february = await forecastMonth(page, { year: 2025, month: 2 });
	const march = await forecastMonth(page, MARCH);
	const april = await forecastMonth(page, { year: 2025, month: 4 });
	expect(march.openingBalance).toBe(february.closingBalance);
	expect(april.openingBalance).toBe(march.closingBalance);
	expect(april.closingBalance).toBe(100_000);
});

test("a pending Transaction is an actual line marked pending", async ({ page }) => {
	const { salary } = await seedMarch(page);
	markPending(salary);
	const month = await forecastMonth(page, MARCH);
	const line = month.days[0]?.lines[0];
	expect(line).toMatchObject({ source: "transaction", transactionId: salary, isPending: true });
	expect(month.totals.inActual).toBe(250_000);
});

test("the month refuses bad input and shows only the signed-in User's Money", async ({ page }) => {
	await seedMarch(page);
	expect((await page.request.get(`${API}/forecast/month?year=2025&month=13`)).status()).toBe(400);

	const context = await page.context().browser()?.newContext();
	if (!context) throw new Error("No browser");
	const other = await context.newPage();
	await signUp(other);
	const theirs = await forecastMonth(other, MARCH);
	expect(theirs.days).toEqual([]);
	expect(theirs.totals.inActual).toBe(0);
	await context.close();
});

test("Month tab chart: bars and balance per day, a weekly view that survives reload", async ({
	page,
}) => {
	await seedMarch(page);
	await page.goto("/forecast?tab=month&month=2025-03");
	const chart = page.getByRole("figure", {
		name: "Money in and out with the Operating cash balance",
	});
	await expect(chart).toBeAttached();
	const fifth = chart.locator('tr[data-date="2025-03-05"]');
	await expect(fifth).toContainText("Mar 5$0.00$120.00$1,060.00");
	await expect(chart.locator('tr[data-projected="true"]')).toHaveCount(0);

	await page.getByRole("radio", { name: "Weekly" }).click();
	await expect(page).toHaveURL(/view=weekly/);
	await page.reload();
	await expect(chart.locator("tbody tr")).toHaveCount(5);
	await expect(chart.locator('tr[data-date="2025-03-01"]')).toContainText("Mar 1 – Mar 7");
	await expect(chart.locator('tr[data-date="2025-03-01"]')).toContainText("$2,500.00");
});

test("Month tab chart marks days below the Safety buffer and future days as planned", async ({
	page,
}) => {
	await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 10_000,
	});
	const next = monthAt(1);
	await page.goto(`/forecast?tab=month&month=${next.year}-${String(next.month).padStart(2, "0")}`);
	const chart = page.getByRole("figure", {
		name: "Money in and out with the Operating cash balance",
	});
	const first = chart.locator("tbody tr").first();
	await expect(first).toHaveAttribute("data-short", "true");
	await expect(first).toHaveAttribute("data-projected", "true");
	await expect(first).toContainText("Planned, Below Safety buffer");
});

function monthParam(at: { year: number; month: number }) {
	return `${at.year}-${String(at.month).padStart(2, "0")}`;
}

async function planRow(
	page: Page,
	at: { year: number; month: number },
	input: { type: string; name: string; dayOfMonth: number; amount: number },
) {
	const sections = (
		(await (await page.request.get(`${API}/forecast/sections?year=${at.year}`)).json()) as {
			data: { id: string; type: string }[];
		}
	).data;
	const section = sections.find((entry) => entry.type === input.type);
	const created = await page.request.post(`${API}/forecast/rows`, {
		data: { sectionId: section?.id, name: input.name, dayOfMonth: input.dayOfMonth },
	});
	expect(created.status()).toBe(201);
	const rowId = ((await created.json()) as { data: { id: string } }).data.id;
	await page.request.put(`${API}/forecast/rows/${rowId}/amounts`, {
		data: { year: at.year, amounts: { [at.month]: input.amount } },
	});
	return rowId;
}

test("Month ledger reads like the spreadsheet: opening, each line with its balance, closing", async ({
	page,
}) => {
	const { checking } = await seedMarch(page);
	await addTransaction(page, {
		name: "Pharmacy",
		amount: -2_000,
		date: "2025-03-05",
		bankAccountId: checking,
	});
	await page.goto("/forecast?tab=month&month=2025-03");

	await expect(page.getByRole("region", { name: "Opening" })).toContainText("-$1,300.00");
	await expect(page.getByRole("region", { name: "Money in" })).toContainText("$2,500.00");
	await expect(page.getByRole("region", { name: "Money out" })).toContainText("$190.00");
	await expect(page.getByRole("region", { name: "Closing", exact: true })).toContainText(
		"$1,010.00",
	);
	await expect(page.getByRole("region", { name: "Lowest" })).toContainText("on Mar 10");

	const ledger = page.getByRole("region", { name: "Every in and out" });
	await expect(ledger.getByText("Opening balance")).toBeVisible();
	await expect(ledger.getByText("Closing balance")).toBeVisible();
	const fifth = ledger.getByRole("region", { name: "March 5, 2025" });
	await expect(fifth.getByRole("button")).toHaveText([
		/Groceries.*-\$120\.00.*\$1,080\.00/,
		/Pharmacy.*-\$20\.00.*\$1,060\.00/,
	]);
	await expect(ledger.getByRole("button", { name: /Dinner/ })).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Jump to today" })).toHaveCount(0);

	await fifth.getByRole("button", { name: /Pharmacy/ }).click();
	const drawer = page.getByRole("dialog");
	await drawer.getByRole("button", { name: "More actions" }).click();
	await page.getByRole("menuitem", { name: "Delete transaction" }).click();
	await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
	await expect(page.getByRole("region", { name: "Money out" })).toContainText("$170.00");
	await expect(fifth.getByRole("button")).toHaveCount(1);
});

test("Month ledger: planned lines open their drawer or the Debt tab", async ({ page }) => {
	await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 500_000,
	});
	const next = monthAt(1);
	await planRow(page, next, {
		type: "fixed_expense",
		name: "Rent",
		dayOfMonth: 10,
		amount: 150_000,
	});
	await page.goto(`/forecast?tab=month&month=${monthParam(next)}`);

	const ledger = page.getByRole("region", { name: "Every in and out" });
	await ledger.getByRole("button", { name: /Rent, Planned Bill, -\$1,500\.00/ }).click();
	await expect(page.getByRole("dialog", { name: "Rent" })).toBeVisible();
	await page.keyboard.press("Escape");

	await expect(page.getByRole("region", { name: "Closing (projected)" })).toContainText(
		"$3,500.00",
	);
});

test("Month ledger: a planned card payment shows the card and opens the Debt tab", async ({
	page,
}) => {
	await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 500_000,
	});
	const card = await createAccount(page, {
		name: "Amex",
		type: "credit",
		displayGroup: "credit",
		currentBalance: 40_000,
	});
	await page.request.patch(`${API}/accounts/${card}`, {
		data: { inDebtPlan: false, statementCloseDay: 5, paymentDueDay: 28 },
	});
	const next = monthAt(1);
	await page.goto(`/forecast?tab=month&month=${monthParam(next)}`);
	const payment = page
		.getByRole("region", { name: "Every in and out" })
		.getByRole("button", { name: /Amex payment, Planned Card payment/ });
	await payment.click();
	await expect(page).toHaveURL(/tab=debt/);
});

test("Month: shortfall callout scrolls to the day; a card with no due date asks for one", async ({
	page,
}) => {
	await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 20_000,
	});
	await createAccount(page, {
		name: "Store card",
		type: "credit",
		displayGroup: "credit",
		currentBalance: 9_000,
	});
	const next = monthAt(1);
	await planRow(page, next, {
		type: "fixed_expense",
		name: "Phone",
		dayOfMonth: 5,
		amount: 10_000,
	});
	await page.goto(`/forecast?tab=month&month=${monthParam(next)}`);

	const callout = page.getByRole("region", { name: "Shortfall" });
	await expect(callout).toContainText("Below the Safety buffer");
	await callout.getByRole("button", { name: /^Show/ }).click();
	await expect(page.locator(`#ledger-day-${monthParam(next)}-05`)).toHaveAttribute(
		"data-highlighted",
		"true",
	);
	await expect(
		page.getByRole("link", { name: "Set a due date for Store card to see its payment" }),
	).toBeVisible();
});

test("Month: empty states and a failed load", async ({ page }) => {
	await page.goto("/forecast?tab=month&month=2025-03");
	await expect(
		page.getByRole("region", { name: "Choose the accounts you pay bills from" }),
	).toBeVisible();

	await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 50_000,
	});
	await page.reload();
	const empty = page.getByRole("region", { name: "Nothing in or out this month." });
	await empty.getByRole("button", { name: "Add a transaction" }).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.keyboard.press("Escape");

	await page.route("**/api/forecast/month**", (route) => route.fulfill({ status: 500 }));
	await page.reload();
	await expect(page.getByText("Could not load this month.")).toBeVisible();
});

type CurrencyMonth = ForecastMonth & {
	currency: string;
	operatingCurrencies: string[];
	safetyBuffer: number;
	shortfalls: { date: string; short: number }[];
};

async function currencyMonth(page: Page, at: { year: number; month: number }, currency?: string) {
	const query = `year=${at.year}&month=${at.month}${currency ? `&currency=${currency}` : ""}`;
	const res = await page.request.get(`${API}/forecast/month?${query}`);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: CurrencyMonth }).data;
}

/** A USD checking and a Reais checking, both in the cash plan; March 2025 in Reais. */
async function seedReais(page: Page) {
	seedFxRate("BRL", "USD", "0.18");
	const usd = await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 500_000,
	});
	const brl = await page.request.post(`${API}/accounts`, {
		data: {
			name: "Nubank",
			type: "checking",
			displayGroup: "cash",
			currentBalance: 172_765,
			isoCurrencyCode: "BRL",
		},
	});
	expect(brl.status()).toBe(201);
	const reais = ((await brl.json()) as { data: { id: string } }).data.id;
	await addTransaction(page, {
		name: "Andre",
		amount: 120_000,
		date: "2025-03-01",
		bankAccountId: reais,
	});
	await addTransaction(page, {
		name: "Italian Citizenship",
		amount: -70_900,
		date: "2025-03-05",
		bankAccountId: reais,
	});
	return { usd, reais };
}

test("each Operating cash currency has its own month, in its own Money", async ({ page }) => {
	await seedReais(page);
	const reais = await currencyMonth(page, MARCH, "BRL");
	expect(reais.currency).toBe("BRL");
	expect(reais.operatingCurrencies).toEqual(["USD", "BRL"]);
	expect(reais.openingBalance).toBe(123_665);
	expect(
		reais.days.flatMap((day) => day.lines.map((line) => [line.name, line.balanceAfter])),
	).toEqual([
		["Andre", 243_665],
		["Italian Citizenship", 172_765],
	]);
	expect(reais.safetyBuffer).toBe(0);

	const dollars = await currencyMonth(page, MARCH);
	expect(dollars.currency).toBe("USD");
	expect(dollars.days).toEqual([]);
	expect(dollars.closingBalance).toBe(500_000);
});

test("a plan row paid from the Reais account plans in Reais, and Reais has its own buffer", async ({
	page,
}) => {
	const { reais } = await seedReais(page);
	const next = monthAt(1);
	const rowId = await planRow(page, next, {
		type: "fixed_expense",
		name: "Car 32/33",
		dayOfMonth: 5,
		amount: 362_000,
	});
	await page.request.patch(`${API}/forecast/rows/${rowId}`, { data: { bankAccountId: reais } });
	const settings = await page.request.patch(`${API}/settings`, {
		data: { safetyBuffers: { BRL: 50_000 } },
	});
	expect(settings.status()).toBe(200);

	const inReais = await currencyMonth(page, next, "BRL");
	expect(inReais.days.flatMap((day) => day.lines.map((line) => [line.name, line.amount]))).toEqual([
		["Car 32/33", -362_000],
	]);
	expect(inReais.safetyBuffer).toBe(50_000);
	expect(inReais.shortfalls.length).toBeGreaterThan(0);

	const inDollars = await currencyMonth(page, next);
	expect(inDollars.days).toEqual([]);
	expect(inDollars.shortfalls).toEqual([]);

	expect(
		(
			await page.request.patch(`${API}/settings`, { data: { safetyBuffers: { BRL: -1 } } })
		).status(),
	).toBe(400);
	expect(
		(await page.request.get(`${API}/forecast/month?year=2025&month=3&currency=reais`)).status(),
	).toBe(400);
});

test("Month tab: a currency switch appears only with Operating cash in two currencies", async ({
	page,
}) => {
	await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 500_000,
	});
	await page.goto("/forecast?tab=month&month=2025-03");
	await expect(page.getByRole("region", { name: "Opening" })).toBeVisible();
	await expect(page.getByRole("radio", { name: "USD" })).toHaveCount(0);

	const context = await page.context().browser()?.newContext();
	if (!context) throw new Error("No browser");
	const other = await context.newPage();
	await signUp(other);
	await seedReais(other);
	await other.goto("/forecast?tab=month&month=2025-03");
	await other.getByRole("radio", { name: "BRL" }).click();
	await expect(other).toHaveURL(/currency=BRL/);
	await expect(other.getByRole("region", { name: "Opening" })).toContainText("R$1,236.65");
	await expect(
		other.getByRole("button", { name: /Italian Citizenship.*balance after R\$1,727\.65/ }),
	).toBeVisible();
	await context.close();
});
