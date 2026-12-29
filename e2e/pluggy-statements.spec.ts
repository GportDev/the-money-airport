import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import {
	cardAccount,
	cardBill,
	cardPurchase,
	checkingAccount,
	connectBank,
	PluggyApp,
	refreshPluggy,
} from "./helpers/pluggy";
import { daysAgo } from "./helpers/snapshots";

const API = "http://localhost:3000/api";
const CLOSED_DAYS_AGO = 2;

type Statement = {
	periodStart: string;
	periodEnd: string;
	statementBalance: number;
	minimumPayment: number | null;
	dueDate: string | null;
	source: string;
};
type Account = {
	id: string;
	displayGroup: string;
	card: {
		statementCloseDay: number | null;
		paymentDueDay: number | null;
		latestStatement: Statement | null;
	} | null;
};
type Plan = { name: string; number: number; count: number; left: number; lastMonth: string };
type Payment = { date: string; amount: number };

/** `YYYY-MM-DD` for a day of the month `offset` months from now. */
function monthDay(offset: number, day: number) {
	const now = new Date();
	return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, day))
		.toISOString()
		.slice(0, 10);
}

/** The same day of the month `months` later, clamped to that month's end. */
function monthsLater(date: string, months: number) {
	const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
	const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
	return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last)))
		.toISOString()
		.slice(0, 10);
}

async function card(page: Page) {
	const res = await page.request.get(`${API}/accounts`);
	const rows = ((await res.json()) as { data: Account[] }).data;
	const found = rows.find((row) => row.displayGroup === "credit");
	if (!found) throw new Error("No card");
	return found;
}

async function patchCard(page: Page, data: Record<string, unknown>) {
	const res = await page.request.patch(`${API}/accounts/${(await card(page)).id}`, { data });
	expect(res.status()).toBe(200);
}

/** Card payments in the BRL plan for `count` months from this one, with Payback left out. */
async function payments(page: Page, count: number): Promise<Payment[]> {
	await patchCard(page, { inDebtPlan: false });
	await page.request.patch(`${API}/settings`, { data: { currency: "BRL" } });
	const months = Array.from({ length: count }, (_, index) => monthDay(index, 1));
	const found: Payment[] = [];
	for (const month of months) {
		const res = await page.request.get(
			`${API}/forecast/month?year=${month.slice(0, 4)}&month=${Number(month.slice(5, 7))}`,
		);
		expect(res.status()).toBe(200);
		const { days } = (
			(await res.json()) as {
				data: { days: { date: string; lines: { kind?: string; amount: number }[] }[] };
			}
		).data;
		for (const day of days) {
			for (const line of day.lines) {
				if (line.kind === "card_payment") found.push({ date: day.date, amount: line.amount });
			}
		}
	}
	return found;
}

async function plans(page: Page) {
	const res = await page.request.get(`${API}/accounts/${(await card(page)).id}/installments`);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: Plan[] }).data;
}

/** A bank with checking and a card that owes `balance` Reais. */
function bankWithCard(balance: number) {
	const app = new PluggyApp();
	const account = cardAccount({ balance });
	const itemId = app.addBank([checkingAccount(), account]);
	return { app, itemId, cardId: account.id };
}

function parcela(number: number, date: string, purchasedOn: string) {
	return cardPurchase({
		description: `Geladeira ${number}/10`,
		amount: 100,
		date: `${date}T15:00:00.000Z`,
		creditCardMetadata: {
			installmentNumber: number,
			totalInstallments: 10,
			purchaseDate: `${purchasedOn}T15:00:00.000Z`,
		},
	});
}

const closedOn = daysAgo(CLOSED_DAYS_AGO);
/** A due day safely after the close and before the next one. */
const dueOn = daysAgo(CLOSED_DAYS_AGO - 10);
const PURCHASED_ON = daysAgo(65);

test("a closed bill is the card's Statement and the plan pays it when it is due", async ({
	page,
}) => {
	const { app, itemId, cardId } = bankWithCard(1850);
	const dueDate = monthDay(1, 10);
	const previousClose = monthsLater(closedOn, -1);
	app.setBills(cardId, [
		cardBill({ dueDate, billClosingDate: closedOn }),
		cardBill({ dueDate: daysAgo(20), billClosingDate: previousClose, totalAmount: 900 }),
	]);
	await connectBank(page, app, itemId);

	expect((await card(page)).card).toMatchObject({
		paymentDueDay: 10,
		statementCloseDay: Number(closedOn.slice(8, 10)),
		latestStatement: {
			periodEnd: closedOn,
			statementBalance: 185_000,
			minimumPayment: 27_750,
			dueDate,
			source: "pluggy",
		},
	});
	const start = (await card(page)).card?.latestStatement?.periodStart ?? "";
	expect(Date.parse(start) - Date.parse(previousClose)).toBe(86_400_000);
	expect((await payments(page, 2))[0]).toEqual({ date: dueDate, amount: -185_000 });

	await page.goto("/accounts");
	await page.getByRole("button", { name: /Cartão Platinum/ }).click();
	const last = page.getByRole("region", { name: "Last statement" });
	await expect(last).toContainText("R$1,850.00");
	await expect(last).toContainText("min R$277.50");
});

test("Pay ahead moves the payment before the due date", async ({ page }) => {
	const { app, itemId, cardId } = bankWithCard(1850);
	const dueDate = monthDay(1, 10);
	app.setBills(cardId, [cardBill({ dueDate, billClosingDate: closedOn })]);
	await connectBank(page, app, itemId);
	await patchCard(page, { payAheadDays: 2 });
	const [payment] = await payments(page, 2);
	expect(payment?.amount).toBe(-185_000);
	expect(payment?.date < dueDate).toBe(true);
});

test("each coming parcela is on one future Statement, and the balance is not paid at once", async ({
	page,
}) => {
	const { app, itemId, cardId } = bankWithCard(1000);
	app.setBills(cardId, [cardBill({ dueDate: dueOn, billClosingDate: closedOn, totalAmount: 0 })]);
	app.setTransactions(cardId, [
		parcela(3, daysAgo(10), PURCHASED_ON),
		parcela(2, daysAgo(40), PURCHASED_ON),
		cardPurchase({ amount: 300, date: `${daysAgo(1)}T15:00:00.000Z` }),
	]);
	await connectBank(page, app, itemId);

	expect(await plans(page)).toEqual([
		expect.objectContaining({
			name: "Geladeira",
			number: 3,
			count: 10,
			left: 70_000,
			lastMonth: monthsLater(closedOn, 7).slice(0, 7),
		}),
	]);
	expect((await payments(page, 11)).map((payment) => payment.amount)).toEqual([
		-40_000, -10_000, -10_000, -10_000, -10_000, -10_000, -10_000,
	]);

	await page.goto("/accounts");
	await page.getByRole("button", { name: /Cartão Platinum/ }).click();
	const installments = page.getByRole("region", { name: "Installments" });
	await expect(installments).toContainText("Geladeira");
	await expect(installments).toContainText("3/10");
	await expect(installments).toContainText("R$100.00/mo");
	await expect(installments).toContainText("R$700.00 left");
});

test("a bank that sends every parcela at once gives the same plan", async ({ page }) => {
	const { app, itemId, cardId } = bankWithCard(1000);
	const posted = daysAgo(10);
	app.setBills(cardId, [cardBill({ dueDate: dueOn, billClosingDate: closedOn, totalAmount: 0 })]);
	app.setTransactions(cardId, [
		...Array.from({ length: 8 }, (_, index) =>
			parcela(index + 3, monthsLater(posted, index), PURCHASED_ON),
		),
		cardPurchase({ amount: 300, date: `${daysAgo(1)}T15:00:00.000Z` }),
	]);
	await connectBank(page, app, itemId);
	expect((await payments(page, 11)).map((payment) => payment.amount)).toEqual([
		-40_000, -10_000, -10_000, -10_000, -10_000, -10_000, -10_000,
	]);
});

test("a parcela already posted after the close is not added again", async ({ page }) => {
	const { app, itemId, cardId } = bankWithCard(1000);
	app.setBills(cardId, [cardBill({ dueDate: dueOn, billClosingDate: closedOn, totalAmount: 0 })]);
	app.setTransactions(cardId, [
		parcela(3, daysAgo(10), PURCHASED_ON),
		parcela(4, daysAgo(0), PURCHASED_ON),
		cardPurchase({ amount: 300, date: `${daysAgo(1)}T15:00:00.000Z` }),
	]);
	await connectBank(page, app, itemId);
	expect((await payments(page, 11)).map((payment) => payment.amount)).toEqual([
		-40_000, -10_000, -10_000, -10_000, -10_000, -10_000, -10_000,
	]);
});

test("a purchase paid off early expects no more parcelas", async ({ page }) => {
	const { app, itemId, cardId } = bankWithCard(0);
	app.setBills(cardId, [
		cardBill({ dueDate: dueOn, billClosingDate: closedOn, totalAmount: 0 }),
		cardBill({ dueDate: daysAgo(24), billClosingDate: daysAgo(34), totalAmount: 100 }),
	]);
	app.setTransactions(cardId, [parcela(2, daysAgo(40), PURCHASED_ON)]);
	await connectBank(page, app, itemId);
	expect(await plans(page)).toEqual([]);
});

test("a Statement replaces its month's projection, and a corrected bill updates it", async ({
	page,
}) => {
	const { app, itemId, cardId } = bankWithCard(1000);
	await connectBank(page, app, itemId);
	await patchCard(page, { paymentDueDay: Number(dueOn.slice(8, 10)) });
	app.setBills(cardId, [cardBill({ dueDate: dueOn, billClosingDate: closedOn, totalAmount: 250 })]);
	await refreshPluggy(page);
	expect((await payments(page, 2))[0]).toEqual({ date: dueOn, amount: -25_000 });

	app.setBills(cardId, [cardBill({ dueDate: dueOn, billClosingDate: closedOn, totalAmount: 260 })]);
	await refreshPluggy(page);
	expect((await payments(page, 2))[0]).toEqual({ date: dueOn, amount: -26_000 });
});

test("without a closing date, the drawer asks for the close day and then uses it", async ({
	page,
}) => {
	const { app, itemId, cardId } = bankWithCard(1850);
	const dueDate = monthDay(1, 10);
	app.setBills(cardId, [cardBill({ dueDate, billClosingDate: null })]);
	await connectBank(page, app, itemId);
	expect((await card(page)).card).toMatchObject({ paymentDueDay: 10, latestStatement: null });

	await page.goto("/accounts");
	await page.getByRole("button", { name: /Cartão Platinum/ }).click();
	await expect(page.getByText("Your bank doesn't send this.")).toBeVisible();
	await page.getByLabel("Statement close day").fill("1");
	await page.getByRole("button", { name: "Save card terms" }).click();
	await expect(page.getByText("Card terms saved")).toBeVisible();

	app.setBills(cardId, [cardBill({ dueDate: monthDay(0, 10), billClosingDate: null })]);
	await refreshPluggy(page);
	expect((await card(page)).card?.latestStatement?.periodEnd).toBe(monthDay(0, 1));
});

test("the User's due day and Statement win over the bank's", async ({ page }) => {
	const { app, itemId, cardId } = bankWithCard(1850);
	await connectBank(page, app, itemId);
	const account = await card(page);
	await patchCard(page, { paymentDueDay: 17 });
	const manual = await page.request.post(`${API}/accounts/${account.id}/statements`, {
		data: { periodStart: daysAgo(32), periodEnd: closedOn, statementBalance: 111_100 },
	});
	expect(manual.status()).toBe(201);

	app.setBills(cardId, [cardBill({ dueDate: dueOn, billClosingDate: closedOn })]);
	await refreshPluggy(page);
	expect((await card(page)).card).toMatchObject({
		paymentDueDay: 17,
		latestStatement: { statementBalance: 111_100, source: "manual" },
	});
});

test("bills that fail to load don't stop Transactions", async ({ page }) => {
	const { app, itemId, cardId } = bankWithCard(1850);
	app.setTransactions(cardId, [cardPurchase()]);
	app.change((state) => {
		state.failures = [{ path: "/bills", code: "HTTP_500" }];
	});
	await connectBank(page, app, itemId);
	const feed = await page.request.get(`${API}/transactions`);
	expect(((await feed.json()) as { data: unknown[] }).data).toHaveLength(1);
});

test("another User can't read the card's Statements or parcelas", async ({ page, browser }) => {
	const { app, itemId } = bankWithCard(1850);
	await connectBank(page, app, itemId);
	const { id } = await card(page);
	const context = await browser.newContext();
	const other = await context.newPage();
	await signUp(other);
	for (const path of ["installments", "statement-period"]) {
		const res = await other.request.get(`${API}/accounts/${id}/${path}`);
		expect(res.status(), path).toBe(404);
	}
	await context.close();
});
