import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import { seedFxRate } from "./helpers/fx";
import {
	cardAccount,
	cardPurchase,
	checkingAccount,
	connectBank,
	noonOn,
	OWNER_CPF,
	PluggyApp,
	pixSent,
	type RawTransaction,
	refreshPluggy,
} from "./helpers/pluggy";
import { daysAgo } from "./helpers/snapshots";

const API = "http://localhost:3000/api";

type Item = {
	id: string;
	name: string;
	amount: number;
	date: string;
	pending: boolean;
	tags: string[];
	category: { id: string; name: string } | null;
	account: { id: string; name: string };
	parcela: { number: number; count: number } | null;
};

async function feed(page: Page) {
	const res = await page.request.get(`${API}/transactions?limit=100`);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: Item[] }).data;
}

async function only(page: Page) {
	const rows = await feed(page);
	expect(rows).toHaveLength(1);
	return rows[0] as Item;
}

async function edit(page: Page, id: string, data: Record<string, unknown>) {
	const res = await page.request.patch(`${API}/transactions/${id}`, { data });
	expect(res.status()).toBe(200);
}

async function categoryId(page: Page, name: string) {
	const res = await page.request.get(`${API}/categories`);
	const rows = ((await res.json()) as { data: { id: string; name: string }[] }).data;
	return rows.find((row) => row.name === name)?.id;
}

/** What Reports count from 30 days ago until today, in Reais. */
async function totals(page: Page) {
	await page.request.patch(`${API}/settings`, { data: { currency: "BRL" } });
	const res = await page.request.get(
		`${API}/reports/income-vs-expenses?dateFrom=${daysAgo(30)}&dateTo=${daysAgo(0)}`,
	);
	expect(res.status()).toBe(200);
	const { months } = (
		(await res.json()) as { data: { months: { income: number; expenses: number }[] } }
	).data;
	return {
		income: months.reduce((sum, row) => sum + row.income, 0),
		expenses: months.reduce((sum, row) => sum + row.expenses, 0),
	};
}

/** Connects a bank with one card, or one checking account, that returns `rows`. */
async function connectWith(page: Page, account: { id: string }, rows: RawTransaction[]) {
	const app = new PluggyApp();
	const itemId = app.addBank([account]);
	app.setTransactions(account.id, rows);
	const connectionId = await connectBank(page, app, itemId);
	return {
		app,
		itemId,
		connectionId,
		setRows: (next: RawTransaction[]) => app.setTransactions(account.id, next),
	};
}

test("a card purchase is money out and a deposit is money in", async ({ page }) => {
	const app = new PluggyApp();
	const card = cardAccount();
	const checking = checkingAccount();
	const itemId = app.addBank([card, checking]);
	app.setTransactions(card.id, [cardPurchase()]);
	app.setTransactions(checking.id, [
		cardPurchase({
			description: "Depósito",
			amount: 3000,
			type: "CREDIT",
			operationType: "OUTROS",
		}),
	]);
	await connectBank(page, app, itemId);

	await page.goto("/transactions");
	await expect(page.getByRole("button", { name: /^Padaria Central.*-R\$45\.90$/ })).toBeVisible();
	await expect(page.getByRole("button", { name: /^Depósito.*\+R\$3,000\.00$/ })).toBeVisible();
});

test("saves every page, and nothing when a page fails", async ({ page }) => {
	const card = cardAccount();
	const { app, connectionId, setRows } = await connectWith(page, card, []);
	setRows([1, 2, 3].map((day) => cardPurchase({ date: noonOn(day) })));
	app.change((state) => {
		state.pageSize = 2;
		state.failures = [{ path: `/v2/transactions?accountId=${card.id}&after=2`, code: "HTTP_500" }];
	});

	const failed = await page.request.post(`${API}/pluggy/connections/${connectionId}/sync`);
	expect(failed.status()).toBe(502);
	expect(await feed(page)).toHaveLength(0);

	app.change((state) => {
		state.failures = [];
	});
	await refreshPluggy(page);
	expect(await feed(page)).toHaveLength(3);
});

test("the accounts stay when the first read of Transactions fails", async ({ page }) => {
	const app = new PluggyApp();
	const card = cardAccount();
	const itemId = app.addBank([card]);
	app.setTransactions(card.id, [cardPurchase()]);
	app.change((state) => {
		state.failures = [{ path: "/v2/transactions", code: "HTTP_500" }];
	});
	await connectBank(page, app, itemId);
	const accounts = await page.request.get(`${API}/accounts`);
	expect(((await accounts.json()) as { data: unknown[] }).data).toHaveLength(1);
	expect(await feed(page)).toHaveLength(0);

	app.change((state) => {
		state.failures = [];
	});
	await refreshPluggy(page);
	expect(await feed(page)).toHaveLength(1);
});

test("the same sync twice changes nothing", async ({ page }) => {
	await connectWith(page, cardAccount(), [cardPurchase(), cardPurchase({ date: noonOn(80) })]);
	const before = await feed(page);
	await refreshPluggy(page);
	expect(before).toHaveLength(2);
	expect(await feed(page)).toEqual(before);
});

test("a purchase at 01:30 UTC is dated the day before", async ({ page }) => {
	await connectWith(page, cardAccount(), [cardPurchase({ date: `${daysAgo(5)}T01:30:00.000Z` })]);
	expect((await only(page)).date).toBe(daysAgo(6));
});

test("a purchase in another currency uses what the bank charged in Reais", async ({ page }) => {
	await connectWith(page, cardAccount(), [
		cardPurchase({ amount: 20, currencyCode: "USD", amountInAccountCurrency: 113.38 }),
	]);
	expect(await only(page)).toMatchObject({ amount: -11_338, pending: false });
});

test("a foreign purchase is an estimate until the bank charges it", async ({ page }) => {
	seedFxRate("EUR", "BRL", "5.6691");
	const purchase = cardPurchase({ amount: 20, currencyCode: "EUR" });
	const { setRows } = await connectWith(page, cardAccount(), [purchase]);
	expect(await only(page)).toMatchObject({ amount: -11_338, pending: true });

	setRows([{ ...purchase, amountInAccountCurrency: 115.02 }]);
	await refreshPluggy(page);
	expect(await only(page)).toMatchObject({ amount: -11_502, pending: false });
});

test("a pending Transaction keeps the User's edits when it posts", async ({ page }) => {
	const purchase = cardPurchase({ status: "PENDING" });
	const { setRows } = await connectWith(page, cardAccount(), [purchase]);
	const pending = await only(page);
	expect(pending.pending).toBe(true);
	await edit(page, pending.id, { name: "Bread", categoryId: await categoryId(page, "Groceries") });

	setRows([{ ...purchase, status: "POSTED", categoryId: "11000000" }]);
	await refreshPluggy(page);
	expect(await only(page)).toMatchObject({
		id: pending.id,
		name: "Bread",
		pending: false,
		category: { name: "Groceries" },
	});
});

test("a Transaction that comes back with a new id a day later is the same one", async ({
	page,
}) => {
	const purchase = cardPurchase({ date: noonOn(3) });
	const { setRows } = await connectWith(page, cardAccount(), [purchase]);
	const first = await only(page);
	await edit(page, first.id, { name: "Bread" });

	setRows([cardPurchase({ date: noonOn(2) })]);
	await refreshPluggy(page);
	expect(await only(page)).toMatchObject({ id: first.id, name: "Bread", date: daysAgo(2) });
});

test("removes what the bank took back last week and keeps what it no longer lists", async ({
	page,
}) => {
	const recent = cardPurchase({ description: "Estornada", amount: 10, date: noonOn(7) });
	const old = cardPurchase({ description: "Antiga", amount: 20, date: noonOn(90) });
	const { setRows } = await connectWith(page, cardAccount(), [recent, old]);
	expect(await feed(page)).toHaveLength(2);

	setRows([]);
	await refreshPluggy(page);
	expect((await only(page)).name).toBe("Antiga");
});

test("a Rule files a purchase first, then Pluggy's category, else Uncategorized", async ({
	page,
}) => {
	const { setRows } = await connectWith(page, cardAccount(), []);
	const rule = await page.request.post(`${API}/transaction-rules`, {
		data: { merchant: "Posto Azul", categoryId: await categoryId(page, "Giving") },
	});
	expect(rule.ok()).toBe(true);
	setRows([
		cardPurchase({ description: "Posto Azul", categoryId: "12000000" }),
		cardPurchase({ description: "Mercado", categoryId: "10000000" }),
		cardPurchase({ description: "Misteriosa", categoryId: "99999999" }),
		cardPurchase({ description: "Sem nada" }),
	]);
	await refreshPluggy(page);
	const byName = Object.fromEntries(
		(await feed(page)).map((row) => [row.name, row.category?.name]),
	);
	expect(byName).toEqual({
		"Posto Azul": "Giving",
		Mercado: "Groceries",
		Misteriosa: "Uncategorized",
		"Sem nada": "Uncategorized",
	});
});

test("a Pix between two connected banks is a Transfer on both sides", async ({ page }) => {
	const app = new PluggyApp();
	const nubank = checkingAccount();
	const c6 = checkingAccount();
	const nubankItem = app.addBank([nubank]);
	const c6Item = app.addBank([c6]);
	app.setTransactions(nubank.id, [pixSent({ date: noonOn(1) })]);
	app.setTransactions(c6.id, [pixSent({ type: "CREDIT", description: "Pix recebido" })]);
	await connectBank(page, app, nubankItem, "Nubank");
	await connectBank(page, app, c6Item, "C6");

	expect((await feed(page)).map((row) => row.tags)).toEqual([["transfer"], ["transfer"]]);
	expect(await totals(page)).toEqual({ income: 0, expenses: 0 });
});

test("a card bill paid from connected checking is a Transfer on both sides", async ({ page }) => {
	const app = new PluggyApp();
	const checking = checkingAccount();
	const card = cardAccount();
	const cardItem = app.addBank([card]);
	const checkingItem = app.addBank([checking]);
	app.setTransactions(card.id, [
		cardPurchase({
			description: "Pagamento recebido",
			amount: 1200,
			type: "CREDIT",
			operationType: "PAGAMENTO_FATURA",
			categoryId: "05000000",
		}),
	]);
	app.setTransactions(checking.id, [
		cardPurchase({
			description: "Pagamento de fatura",
			amount: 1200,
			operationType: "OUTROS",
			categoryId: "05000000",
			date: noonOn(1),
		}),
	]);
	await connectBank(page, app, cardItem);
	expect(await only(page)).toMatchObject({ tags: ["transfer"], amount: 120_000 });
	expect(await totals(page)).toEqual({ income: 0, expenses: 0 });

	await connectBank(page, app, checkingItem);
	expect((await feed(page)).map((row) => row.tags)).toEqual([["transfer"], ["transfer"]]);
	expect(await totals(page)).toEqual({ income: 0, expenses: 0 });
});

test("a bill paid for a card that isn't connected is a Debt Payment", async ({ page }) => {
	await connectWith(page, checkingAccount(), [
		cardPurchase({ description: "Pagamento de fatura", amount: 1200, operationType: "OUTROS" }),
	]);
	expect(await only(page)).toMatchObject({ tags: [], category: { name: "Debt Payment" } });
	expect((await totals(page)).expenses).toBe(120_000);
});

test("a Pix to another person is spending, and their CPF is not kept", async ({ page }) => {
	await connectWith(page, checkingAccount(), [pixSent({ amount: 80 })]);
	const row = await only(page);
	expect(row).toMatchObject({ tags: [], name: "Transferência enviada - João Fictício" });
	const detail = await page.request.get(`${API}/transactions/${row.id}`);
	expect(await detail.text()).not.toContain(OWNER_CPF);
	expect((await totals(page)).expenses).toBe(8_000);
});

test("a parcela shows its number, counts its own amount, and can't be planned again", async ({
	page,
}) => {
	const parcela = (number: number, days: number) =>
		cardPurchase({
			description: `Geladeira ${number}/10`,
			amount: 100,
			date: noonOn(days),
			creditCardMetadata: {
				installmentNumber: number,
				totalInstallments: 10,
				purchaseDate: noonOn(61),
			},
		});
	const future = [4, 5, 6, 7, 8, 9, 10].map((number) => parcela(number, (3 - number) * 30));
	await connectWith(page, cardAccount(), [parcela(3, 0), ...future]);
	const row = await only(page);
	expect(row).toMatchObject({ name: "Geladeira", parcela: { number: 3, count: 10 } });

	const today = daysAgo(0);
	await page.request.patch(`${API}/settings`, { data: { currency: "BRL" } });
	const budget = await page.request.get(
		`${API}/budgets?year=${today.slice(0, 4)}&month=${Number(today.slice(5, 7))}`,
	);
	expect(JSON.stringify(await budget.json())).toContain('"actual":10000');

	const plan = await page.request.put(`${API}/transactions/${row.id}/installments`, {
		data: { count: 3, firstMonth: today.slice(0, 7) },
	});
	expect(plan.status()).toBe(400);

	await page.goto("/transactions");
	const feedRow = page.getByRole("button", { name: /^Geladeira, Parcela 3 of 10/ });
	await expect(page.getByText("3/10", { exact: true })).toBeVisible();
	await feedRow.press("Enter");
	const drawer = page.getByRole("dialog");
	await expect(drawer.getByText("Parcela 3 of 10")).toBeVisible();
	await expect(drawer.getByText("Pay in installments")).toHaveCount(0);
});

test("past balances are estimated for checking and not for a card", async ({ page }) => {
	const app = new PluggyApp();
	const card = cardAccount();
	const checking = checkingAccount({ balance: 1000 });
	const itemId = app.addBank([card, checking]);
	app.setTransactions(card.id, [cardPurchase({ date: noonOn(5) })]);
	app.setTransactions(checking.id, [pixSent({ amount: 80, date: noonOn(5) })]);
	await connectBank(page, app, itemId);
	await page.request.patch(`${API}/settings`, { data: { currency: "BRL" } });
	const res = await page.request.get(
		`${API}/reports/balance-history?dateFrom=${daysAgo(6)}&dateTo=${daysAgo(6)}`,
	);
	const { points } = ((await res.json()) as { data: { points: { balance: number }[] } }).data;
	expect(points.map((point) => point.balance)).toEqual([108_000]);
});

test("a hidden account keeps syncing", async ({ page }) => {
	const { setRows } = await connectWith(page, checkingAccount(), [pixSent({ amount: 80 })]);
	const row = await only(page);
	const hidden = await page.request.patch(`${API}/accounts/${row.account.id}`, {
		data: { isHidden: true },
	});
	expect(hidden.status()).toBe(200);
	setRows([pixSent({ amount: 80 }), pixSent({ amount: 20 })]);
	await refreshPluggy(page);
	expect(await feed(page)).toHaveLength(2);
	expect((await totals(page)).expenses).toBe(10_000);
});

test("Users with the same Pluggy account never touch each other's Transactions", async ({
	page,
	browser,
}) => {
	const { app, itemId, connectionId, setRows } = await connectWith(page, cardAccount(), [
		cardPurchase(),
	]);
	const context = await browser.newContext();
	const other = await context.newPage();
	await signUp(other);
	await connectBank(other, app, itemId);
	const theirs = await feed(other);
	expect(theirs).toHaveLength(1);

	setRows([]);
	await refreshPluggy(page);
	expect(await feed(page)).toHaveLength(0);
	expect(await feed(other)).toEqual(theirs);
	const foreign = await other.request.post(`${API}/pluggy/connections/${connectionId}/sync`);
	expect(foreign.status()).toBe(404);
	await context.close();
});
