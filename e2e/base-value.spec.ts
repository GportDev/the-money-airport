import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import { publishRates, seedFxRate } from "./helpers/fx";
import { daysAgo } from "./helpers/snapshots";

const API = "http://localhost:3000/api";
const RATE = "5.6691";
const PHONE = { width: 375, height: 812 };

async function post<T>(page: Page, path: string, data: Record<string, unknown>) {
	const res = await page.request.post(`${API}${path}`, { data });
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: T }).data;
}

async function setBase(page: Page, currency: string) {
	const res = await page.request.patch(`${API}/settings`, { data: { currency } });
	expect(res.status()).toBe(200);
}

function addAccount(page: Page, isoCurrencyCode: string, currentBalance: number) {
	return post<{ id: string }>(page, "/accounts", {
		name: `${isoCurrencyCode} checking`,
		type: "checking",
		displayGroup: "cash",
		currentBalance,
		isoCurrencyCode,
	});
}

function addExpense(page: Page, bankAccountId: string, amount: number, date: string) {
	return post<{ id: string }>(page, "/transactions", {
		name: "Padaria",
		amount,
		date,
		bankAccountId,
	});
}

function lastSunday() {
	const now = new Date();
	const back = now.getUTCDay() === 0 ? 7 : now.getUTCDay();
	return back;
}

function shortDate(isoDate: string) {
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	}).format(new Date(`${isoDate}T00:00:00Z`));
}

async function openExpense(page: Page) {
	await page.goto("/transactions");
	await page.getByRole("button", { name: /^Padaria/ }).press("Enter");
	return page.getByRole("dialog");
}

for (const viewport of [null, PHONE]) {
	const at = viewport ? "at 375px" : "on desktop";

	test(`an account in Reais shows its Base value and the rate ${at}`, async ({ page }) => {
		if (viewport) await page.setViewportSize(viewport);
		seedFxRate("EUR", "BRL", RATE);
		await setBase(page, "EUR");
		await addAccount(page, "BRL", 5_168_000);

		await page.goto("/accounts");
		const row = page.getByRole("button", { name: /BRL checking/ });
		await expect(row).toContainText("R$51,680.00");
		await expect(row).toContainText("≈ €9,116.09");
		await row.click();
		await expect(page.getByRole("dialog")).toContainText("≈ €9,116.09 · R$5.6691 per €");
	});

	test(`an expense in Reais shows its Base value at its own date ${at}`, async ({ page }) => {
		if (viewport) await page.setViewportSize(viewport);
		seedFxRate("EUR", "BRL", RATE);
		await setBase(page, "EUR");
		const account = await addAccount(page, "BRL", 0);
		await addExpense(page, account.id, -20_000, daysAgo(3));

		const drawer = await openExpense(page);
		await expect(drawer).toContainText(`≈ -€35.28 · R$5.6691 per € · ${shortDate(daysAgo(3))}`);
	});
}

test("a weekend expense shows the day its rate was published", async ({ page }) => {
	const sunday = lastSunday();
	publishRates("ILS", "BRL", { [daysAgo(sunday + 2)]: 1.5, [daysAgo(sunday + 3)]: 1.4 });
	await setBase(page, "ILS");
	const account = await addAccount(page, "BRL", 0);
	await addExpense(page, account.id, -15_000, daysAgo(sunday));

	const drawer = await openExpense(page);
	await expect(drawer).toContainText(
		`≈ -₪100.00 · R$1.5000 per ₪ · ${shortDate(daysAgo(sunday + 2))}`,
	);
});

test("an account and an expense in the Base currency show no second number", async ({ page }) => {
	const account = await addAccount(page, "USD", 100_000);
	await addExpense(page, account.id, -1_000, daysAgo(1));

	await page.goto("/accounts");
	const row = page.getByRole("button", { name: /USD checking/ });
	await expect(row).toContainText("$1,000.00");
	await expect(row).not.toContainText("≈");
	const drawer = await openExpense(page);
	await expect(drawer.getByLabel("Amount")).toHaveValue("-10.00");
	await expect(drawer).not.toContainText("≈");
});

test("a linked transfer between currencies keeps only the rate it got", async ({ page }) => {
	seedFxRate("EUR", "BRL", RATE);
	await setBase(page, "EUR");
	const euros = await addAccount(page, "EUR", 0);
	const reais = await addAccount(page, "BRL", 0);
	const sent = await addExpense(page, euros.id, -10_000, daysAgo(2));
	const received = await addExpense(page, reais.id, 56_000, daysAgo(2));
	const linked = await page.request.post(`${API}/transactions/${sent.id}/link-transfer`, {
		data: { otherId: received.id },
	});
	expect(linked.ok()).toBe(true);

	await page.goto("/transactions");
	await page.getByRole("button", { name: /^Padaria.*R\$560\.00/ }).press("Enter");
	const drawer = page.getByRole("dialog");
	await expect(drawer).toContainText("5.6000 BRL per EUR");
	await expect(drawer).not.toContainText("≈");
});

test("a currency with no rate shows only its own amount and says so", async ({ page }) => {
	const account = await addAccount(page, "ARS", 500_000);
	await addExpense(page, account.id, -1_000, daysAgo(1));

	await page.goto("/accounts");
	const row = page.getByRole("button", { name: /ARS checking/ });
	await expect(row).toContainText("ARS 5,000.00");
	await expect(row).not.toContainText("≈");
	await row.click();
	await expect(page.getByRole("dialog")).toContainText("No exchange rate into USD.");
	const drawer = await openExpense(page);
	await expect(drawer).toContainText("No exchange rate into USD.");
});

test("Settings says where the rates come from", async ({ page }) => {
	await page.goto("/settings");
	await expect(
		page.getByText(
			"Reais use Banco Central's PTAX closing rate. Other currencies use the European Central Bank.",
		),
	).toBeVisible();
});

test("another User's account and Transaction are not found", async ({ page, browser }) => {
	const account = await addAccount(page, "BRL", 100);
	const expense = await addExpense(page, account.id, -100, daysAgo(1));
	const context = await browser.newContext();
	const other = await context.newPage();
	await signUp(other);

	const theirs = await other.request.patch(`${API}/accounts/${account.id}`, {
		data: { name: "x" },
	});
	expect(theirs.status()).toBe(404);
	const list = await other.request.get(`${API}/accounts`);
	expect(((await list.json()) as { data: unknown[] }).data).toEqual([]);
	expect((await other.request.get(`${API}/transactions/${expense.id}`)).status()).toBe(404);
	await context.close();
});
