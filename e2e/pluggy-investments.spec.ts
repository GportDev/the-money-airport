import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import {
	cardAccount,
	cardPurchase,
	checkingAccount,
	connectBank,
	investment,
	investmentAccountId,
	noonOn,
	PluggyApp,
	pixSent,
	refreshPluggy,
} from "./helpers/pluggy";
import { daysAgo } from "./helpers/snapshots";

const API = "http://localhost:3000/api";
const CDI = { remuneration: { indexer: "CDI" } };

type Account = {
	id: string;
	name: string;
	displayGroup: string;
	currentBalance: number;
	isoCurrencyCode: string;
	institutionName: string | null;
	pluggyConnection: { problem: string | null };
};
type Found = {
	accounts: { pluggyAccountId: string; name: string; type: string; currentBalance: number }[];
	unavailable: { name: string; reason: string }[];
};

async function get<T>(page: Page, path: string) {
	const res = await page.request.get(`${API}${path}`);
	expect(res.status(), path).toBe(200);
	return ((await res.json()) as { data: T }).data;
}

const accounts = (page: Page) => get<Account[]>(page, "/accounts");

async function balanceOf(page: Page, name: string) {
	return (await accounts(page)).find((account) => account.name === name)?.currentBalance;
}

async function find(page: Page, app: PluggyApp, itemId: string, bankName = "Nubank") {
	const res = await page.request.post(`${API}/pluggy/find`, {
		data: { itemId, bankName, credentials: app.credentials },
	});
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: Found }).data;
}

/** A caixinha in Pluggy's shape, with one amount for each rate it earns. */
function caixinha(...amounts: number[]) {
	return {
		identification: "reserve-1",
		name: "Viagem",
		availableAmounts: amounts.map((amount) => ({ amount, currencyCode: "BRL", ...CDI })),
	};
}

function bankData(fields: Record<string, unknown>) {
	return { closingBalance: 0, automaticallyInvestedBalance: 0, ...fields };
}

/** A bank with checking and these investments, all of it added. */
async function connectInvestments(page: Page, rows: Record<string, unknown>[]) {
	const app = new PluggyApp();
	const checking = checkingAccount({ balance: 2000 });
	const itemId = app.addBank([checking]);
	app.setInvestments(itemId, rows);
	const ids = [investmentAccountId(itemId)];
	const connectionId = await connectBank(page, app, itemId, "Nubank", ids);
	return { app, checking, itemId, connectionId };
}

test("offers one investment account per bank and shows it under Investments", async ({ page }) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount()]);
	app.setInvestments(itemId, [
		investment(),
		investment({ balance: 500 }),
		investment({ balance: 900, status: "TOTAL_WITHDRAWAL" }),
	]);
	await page.goto("/accounts");
	await page.getByRole("button", { name: "Add account" }).first().click();
	await page.getByRole("button", { name: "Connect a Brazilian bank" }).click();
	const drawer = page.getByRole("dialog", { name: "Connect a Brazilian bank" });
	await drawer.getByLabel("Client ID").fill(app.clientId);
	await drawer.getByLabel("Client Secret").fill(app.state.clientSecret);
	await drawer.getByLabel("Item ID").fill(itemId);
	await drawer.getByLabel("Bank name").fill("Nubank");
	await drawer.getByRole("button", { name: "Find accounts" }).click();
	const row = drawer.getByRole("listitem").filter({ hasText: "Nubank investments" });
	await expect(row).toContainText("R$1,500.00");
	await drawer.getByRole("button", { name: "Connect", exact: true }).click();
	await expect(page.getByText("Nubank connected")).toBeVisible();
	await expect(page.getByRole("button", { name: /Nubank investments/ })).toContainText(
		"R$1,500.00",
	);

	await page.goto("/investments");
	const list = page.getByRole("list", { name: "Investment accounts" });
	await expect(list.getByRole("listitem")).toHaveCount(1);
	await expect(list).toContainText("Nubank investments");
	expect((await accounts(page)).map((account) => account.displayGroup).sort()).toEqual([
		"cash",
		"investment",
	]);
});

test("counts what an investment pays after taxes, on every page of the answer", async ({
	page,
}) => {
	const { app, itemId } = await connectInvestments(page, [
		investment({ balance: 1030, amount: 1050 }),
	]);
	expect(await balanceOf(page, "Nubank investments")).toBe(103_000);
	app.setInvestments(
		itemId,
		[1, 2, 3].map((balance) => investment({ balance, amount: balance })),
	);
	app.change((state) => {
		state.pageSize = 2;
	});
	await refreshPluggy(page);
	expect(await balanceOf(page, "Nubank investments")).toBe(600);
});

test("an investment withdrawn in full leaves the account at zero", async ({ page }) => {
	const { app, itemId } = await connectInvestments(page, [investment()]);
	app.setInvestments(itemId, [investment({ status: "TOTAL_WITHDRAWAL" })]);
	await refreshPluggy(page);
	expect(await balanceOf(page, "Nubank investments")).toBe(0);
});

test("caixinhas count as investments, once each, and never as checking", async ({ page }) => {
	const app = new PluggyApp();
	const checking = checkingAccount({
		balance: 0,
		bankData: bankData({
			hasReservedBalance: true,
			reservedBalances: [caixinha(300, 50), caixinha(1000)],
		}),
	});
	const itemId = app.addBank([checking]);
	app.setInvestments(itemId, [investment({ balance: 1000, amount: 1010 })]);
	await connectBank(page, app, itemId, "Nubank", [investmentAccountId(itemId)]);
	expect(await balanceOf(page, "Nubank investments")).toBe(135_000);
	expect(await balanceOf(page, "Conta Corrente")).toBe(0);

	app.setInvestments(itemId, []);
	app.change(() => {
		checking.bankData = bankData({ hasReservedBalance: false, reservedBalances: null });
	});
	await refreshPluggy(page);
	expect(await balanceOf(page, "Nubank investments")).toBe(0);
});

test("says so when the bank reports money set aside without the amount", async ({ page }) => {
	const app = new PluggyApp();
	const itemId = app.addBank([
		checkingAccount({ bankData: bankData({ hasReservedBalance: true, reservedBalances: [] }) }),
	]);
	const found = await find(page, app, itemId);
	expect(found.accounts.map((account) => account.type)).toEqual(["checking"]);
	expect(found.unavailable).toEqual([
		{ name: "Money set aside", reason: "The bank did not say how much there is." },
	]);
});

test("money the bank counts in checking and as an investment counts once", async ({ page }) => {
	const app = new PluggyApp();
	const checking = checkingAccount({
		balance: 2000,
		bankData: bankData({ automaticallyInvestedBalance: 1500 }),
	});
	const itemId = app.addBank([checking]);
	app.setInvestments(itemId, [investment({ balance: 1500, amount: 1500 })]);
	await connectBank(page, app, itemId);
	expect(await balanceOf(page, "Conta Corrente")).toBe(200_000);

	await connectBankAgain(page, app, itemId, [investmentAccountId(itemId)]);
	expect(await balanceOf(page, "Conta Corrente")).toBe(50_000);
	expect(await balanceOf(page, "Nubank investments")).toBe(150_000);

	app.change((state) => {
		state.failures = [{ path: "/v2/investments", code: "INTERNAL_SERVER_ERROR" }];
	});
	await refreshPluggy(page);
	expect(await balanceOf(page, "Conta Corrente")).toBe(50_000);
	expect(await balanceOf(page, "Nubank investments")).toBe(150_000);
});

test("money invested by the bank and not listed as an investment stays in checking", async ({
	page,
}) => {
	const app = new PluggyApp();
	const itemId = app.addBank([
		checkingAccount({
			balance: 2000,
			bankData: bankData({ automaticallyInvestedBalance: 1500 }),
		}),
	]);
	app.setInvestments(itemId, [investment()]);
	await connectBank(page, app, itemId, "Itaú", [investmentAccountId(itemId)]);
	expect(await balanceOf(page, "Conta Corrente")).toBe(200_000);
});

test("moving money into an investment changes neither net worth nor Spending", async ({ page }) => {
	const app = new PluggyApp();
	const checking = checkingAccount({ balance: 1000, currencyCode: "USD" });
	const itemId = app.addBank([checking]);
	app.setInvestments(itemId, [investment({ balance: 500, currencyCode: "USD" })]);
	await connectBank(page, app, itemId, "Nubank", [investmentAccountId(itemId, "USD")]);
	const netWorth = async () =>
		(await get<{ current: number }>(page, "/accounts/net-worth?range=1m")).current;
	expect(await netWorth()).toBe(150_000);

	app.change(() => {
		checking.balance = 800;
	});
	app.setInvestments(itemId, [investment({ balance: 700, currencyCode: "USD" })]);
	const move = { currencyCode: "USD", operationType: "OUTROS", amount: 200 };
	app.setTransactions(checking.id, [
		cardPurchase({ ...move, description: "Aplicação RDB" }),
		cardPurchase({ ...move, description: "Fundo", categoryId: "03020000", date: noonOn(1) }),
		cardPurchase({
			...move,
			type: "CREDIT",
			description: "Resgate",
			operationType: "RESGATE_APLIC_FINANCEIRA",
			date: noonOn(2),
		}),
	]);
	await refreshPluggy(page);
	expect(await netWorth()).toBe(150_000);
	const rows = await get<{ tags: string[]; category: { name: string } }[]>(page, "/transactions");
	expect(rows.map((row) => [row.tags, row.category.name])).toEqual(
		Array(3).fill([["savings_transfer"], "Savings Transfer"]),
	);
	const range = `dateFrom=${daysAgo(40)}&dateTo=${daysAgo(0)}`;
	const spending = await get<{ categories: unknown[] }>(
		page,
		`/reports/spending-by-category?${range}`,
	);
	expect(spending.categories).toEqual([]);
	const flow = await get<{ months: { income: number; expenses: number }[] }>(
		page,
		`/reports/income-vs-expenses?${range}`,
	);
	expect(flow.months.map(({ income, expenses }) => income + expenses)).toEqual(
		flow.months.map(() => 0),
	);
});

test("a Pix is not an investment, even when Pluggy files it as one", async ({ page }) => {
	const { app, checking } = await connectInvestments(page, [investment()]);
	app.setTransactions(checking.id, [pixSent({ amount: 200, categoryId: "03000000" })]);
	await refreshPluggy(page);
	const rows = await get<{ tags: string[] }[]>(page, "/transactions");
	expect(rows.map((row) => row.tags)).toEqual([[]]);
});

test("each currency has its own investment account", async ({ page }) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount()]);
	app.setInvestments(itemId, [investment(), investment({ balance: 80, currencyCode: "USD" })]);
	const found = await find(page, app, itemId);
	expect(found.accounts.slice(1).map((row) => [row.name, row.currentBalance])).toEqual([
		["Nubank investments", 100_000],
		["Nubank investments (USD)", 8_000],
	]);
});

test("a bank connected earlier offers its investments when its Item ID is pasted again", async ({
	page,
}) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount()]);
	await connectBank(page, app, itemId);
	expect((await find(page, app, itemId)).accounts).toEqual([]);
	app.setInvestments(itemId, [investment()]);
	await refreshPluggy(page);
	expect(await accounts(page)).toHaveLength(1);
	expect((await find(page, app, itemId)).accounts.map((row) => row.name)).toEqual([
		"Nubank investments",
	]);
});

test("investments that fail to load keep their balance and stop nothing else", async ({ page }) => {
	const { app, checking, itemId } = await connectInvestments(page, [investment()]);
	app.setInvestments(itemId, [investment({ balance: 9 })]);
	app.setTransactions(checking.id, [pixSent()]);
	app.change((state) => {
		checking.balance = 10;
		state.failures = [{ path: "/v2/investments", code: "INTERNAL_SERVER_ERROR" }];
	});
	await refreshPluggy(page);
	expect(await balanceOf(page, "Conta Corrente")).toBe(1_000);
	expect(await balanceOf(page, "Nubank investments")).toBe(100_000);
	expect(await get<unknown[]>(page, "/transactions")).toHaveLength(1);
	expect((await accounts(page))[0]?.pluggyConnection.problem).toBe("not_read");
	expect((await find(page, app, itemId)).unavailable).toEqual([
		{ name: "Investments", reason: "Pluggy could not read them. Try again later." },
	]);
});

test("a renewed bank keeps its investment account", async ({ page }) => {
	const { app, itemId, connectionId } = await connectInvestments(page, [investment()]);
	const before = await accounts(page);
	const newItemId = app.renewBank(itemId);
	app.setInvestments(newItemId, [investment({ balance: 1200 })]);
	const res = await page.request.post(`${API}/pluggy/connections/${connectionId}/renew`, {
		data: { itemId: newItemId },
	});
	expect(res.ok()).toBe(true);
	expect((await accounts(page)).map((row) => row.id)).toEqual(before.map((row) => row.id));
	expect(await balanceOf(page, "Nubank investments")).toBe(120_000);
});

test("another User can't open an investment account", async ({ page, browser }) => {
	await connectInvestments(page, [investment()]);
	const owned = (await accounts(page)).find((row) => row.displayGroup === "investment");
	const context = await browser.newContext();
	const other = await context.newPage();
	await signUp(other);
	const res = await other.request.get(`${API}/accounts/${owned?.id}`);
	expect(res.status()).toBe(404);
	await context.close();
});

test("a bank with only a card and no investments offers none", async ({ page }) => {
	const app = new PluggyApp();
	const itemId = app.addBank([cardAccount()]);
	const found = await find(page, app, itemId, "C6");
	expect(found.accounts.map((row) => row.type)).toEqual(["credit"]);
	expect(found.unavailable).toEqual([]);
});

/** Adds accounts to a bank that is already connected. */
async function connectBankAgain(page: Page, app: PluggyApp, itemId: string, accountIds: string[]) {
	const res = await page.request.post(`${API}/pluggy/connections`, {
		data: { itemId, bankName: "Nubank", credentials: app.credentials, accountIds },
	});
	expect(res.status()).toBe(201);
}
