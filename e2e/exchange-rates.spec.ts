import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { publishRates, rateRequests, storeRates } from "./helpers/fx";
import { daysAgo, seedSnapshot } from "./helpers/snapshots";

const API = "http://localhost:3000/api";

type NetWorth = {
	current: number;
	series: { date: string; value: number }[];
};

/** Each test uses its own pair of currencies: rates are shared by every User. */
async function useBase(page: Page, currency: string) {
	const res = await page.request.patch(`${API}/settings`, { data: { currency } });
	expect(res.status()).toBe(200);
}

async function addAccount(page: Page, isoCurrencyCode: string, currentBalance: number) {
	const res = await page.request.post(`${API}/accounts`, {
		data: {
			name: `${isoCurrencyCode} cash`,
			type: "checking",
			displayGroup: "cash",
			currentBalance,
			isoCurrencyCode,
		},
	});
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: { id: string } }).data.id;
}

async function netWorth(page: Page, range = "1m") {
	const res = await page.request.get(`${API}/accounts/net-worth?range=${range}`);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: NetWorth }).data;
}

type Report = { months: { expenses: number }[]; omittedCurrencies: string[] };

/** Reports for the day of an expense, right after adding it. */
async function reportWithExpense(page: Page, date: string, amount: number, accountId: string) {
	const created = await page.request.post(`${API}/transactions`, {
		data: { name: "Dinner", amount: -amount, date, bankAccountId: accountId },
	});
	expect(created.status()).toBe(201);
	const res = await page.request.get(
		`${API}/reports/income-vs-expenses?dateFrom=${date}&dateTo=${date}`,
	);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: Report }).data;
}

/** The latest Sunday at least a week back, so the days around it are settled. */
function pastSunday() {
	const date = new Date();
	date.setUTCDate(date.getUTCDate() - 7 - date.getUTCDay());
	return date;
}

function shifted(date: Date, days: number) {
	const next = new Date(date);
	next.setUTCDate(next.getUTCDate() + days);
	return next.toISOString().slice(0, 10);
}

test("a balance in Reais counts at the published rate", async ({ page }) => {
	publishRates("CAD", "BRL", { [daysAgo(1)]: 5.6691 });
	await useBase(page, "CAD");
	await addAccount(page, "BRL", 566_910);
	expect((await netWorth(page)).current).toBe(100_000);
});

test("a rate checked two days ago is replaced by the newer one", async ({ page }) => {
	publishRates("AUD", "BRL", { [daysAgo(3)]: 4, [daysAgo(1)]: 5 });
	storeRates("AUD", "BRL", { [daysAgo(3)]: 4 }, 48);
	await useBase(page, "AUD");
	await addAccount(page, "BRL", 100_000);
	expect((await netWorth(page)).current).toBe(20_000);
});

test("a rate checked an hour ago is used without asking the source", async ({ page }) => {
	publishRates("CHF", "BRL", { [daysAgo(1)]: 5 });
	storeRates("CHF", "BRL", { [daysAgo(3)]: 4 }, 1);
	await useBase(page, "CHF");
	await addAccount(page, "BRL", 100_000);
	expect((await netWorth(page)).current).toBe(25_000);
	expect(rateRequests("CHF", "BRL")).toHaveLength(0);
});

test("a Sunday expense converts at the last business day's rate", async ({ page }) => {
	const sunday = pastSunday();
	publishRates("DKK", "BRL", {
		[shifted(sunday, -9)]: 9,
		[shifted(sunday, -3)]: 5.6779,
		[shifted(sunday, 1)]: 7,
	});
	await useBase(page, "DKK");
	const account = await addAccount(page, "BRL", 0);
	const report = await reportWithExpense(page, shifted(sunday, 0), 56_779, account);
	expect(report.months[0]?.expenses).toBe(10_000);
});

test("a rate from months before is never used for a later Transaction", async ({ page }) => {
	publishRates("GBP", "BRL", { [daysAgo(200)]: 4, [daysAgo(60)]: 8 });
	storeRates("GBP", "BRL", { [daysAgo(200)]: 4 }, 24 * 200);
	await useBase(page, "GBP");
	const account = await addAccount(page, "BRL", 0);
	const report = await reportWithExpense(page, daysAgo(58), 80_000, account);
	expect(report.months[0]?.expenses).toBe(10_000);
});

test("each day of the net worth chart uses its own rate, from one request", async ({ page }) => {
	publishRates("JPY", "BRL", { [daysAgo(20)]: 4, [daysAgo(10)]: 5, [daysAgo(1)]: 8 });
	await useBase(page, "JPY");
	const account = await addAccount(page, "BRL", 40_000);
	seedSnapshot(account, daysAgo(20), 40_000);
	const { series } = await netWorth(page, "1y");
	const valueOn = (date: string) => series.find((point) => point.date === date)?.value;
	expect(valueOn(daysAgo(15))).toBe(10_000);
	expect(valueOn(daysAgo(10))).toBe(8_000);
	expect(valueOn(daysAgo(0))).toBe(5_000);
	expect(rateRequests("JPY", "BRL")).toHaveLength(1);
});

test("a pair and its inverse agree", async ({ page }) => {
	publishRates("NOK", "BRL", { [daysAgo(1)]: 5.6691 });
	await useBase(page, "BRL");
	await addAccount(page, "NOK", 100_000);
	const inReais = (await netWorth(page)).current;
	expect(inReais).toBe(566_910);
	await useBase(page, "NOK");
	await addAccount(page, "BRL", inReais);
	expect((await netWorth(page)).current).toBe(200_000);
	expect(rateRequests("NOK", "BRL")).toHaveLength(1);
});

test("Reais use Banco Central, and a pair it does not publish uses the ECB", async ({ page }) => {
	publishRates("SEK", "BRL", { [daysAgo(1)]: 2 });
	publishRates("MXN", "BRL", { [daysAgo(1)]: 4 });
	await useBase(page, "BRL");
	await addAccount(page, "SEK", 100);
	await addAccount(page, "MXN", 100);
	expect((await netWorth(page)).current).toBe(600);
	expect(rateRequests("SEK", "BRL")[0]?.provider).toBe("BCB");
	expect(rateRequests("MXN", "BRL")[0]?.provider).toBe("ECB");
});

test("with the source down, a rate three days old still converts", async ({ page }) => {
	publishRates("PLN", "ZAR", {}, { isDown: true });
	storeRates("PLN", "ZAR", { [daysAgo(3)]: 4 }, 72);
	await useBase(page, "ZAR");
	await addAccount(page, "PLN", 100_000);
	expect((await netWorth(page)).current).toBe(400_000);
});

test("with the source down, a rate twenty days old leaves the currency out", async ({ page }) => {
	publishRates("HUF", "ZAR", {}, { isDown: true });
	storeRates("HUF", "ZAR", { [daysAgo(20)]: 4 }, 24 * 20);
	await useBase(page, "ZAR");
	const account = await addAccount(page, "HUF", 100_000);
	expect((await netWorth(page)).current).toBe(0);
	const report = await reportWithExpense(page, daysAgo(0), 1_000, account);
	expect(report.omittedCurrencies).toEqual(["HUF"]);
});

test("an account in the Base currency asks for no rate", async ({ page }) => {
	publishRates("CZK", "CZK", { [daysAgo(1)]: 2 });
	await useBase(page, "CZK");
	await addAccount(page, "CZK", 100_000);
	expect((await netWorth(page)).current).toBe(100_000);
	expect(rateRequests("CZK", "CZK")).toHaveLength(0);
});
