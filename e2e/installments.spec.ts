import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import { daysAgo } from "./helpers/snapshots";

const API = "http://localhost:3000/api";

type Plan = {
	transactionId: string;
	name: string;
	count: number;
	number: number;
	installmentAmount: number;
	total: number;
	left: number;
	lastMonth: string;
};
type MonthLine = { kind?: string; name: string; amount: number };

function monthOffset(offset: number) {
	const now = new Date();
	const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
	return {
		year: date.getUTCFullYear(),
		month: date.getUTCMonth() + 1,
		ym: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
	};
}

async function createAccount(page: Page, input: Record<string, unknown>) {
	const res = await page.request.post(`${API}/accounts`, { data: input });
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: { id: string } }).data.id;
}

async function addTransaction(page: Page, data: Record<string, unknown>) {
	const res = await page.request.post(`${API}/transactions`, { data });
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: { id: string } }).data.id;
}

async function cardPayments(page: Page, at: { year: number; month: number }) {
	const res = await page.request.get(`${API}/forecast/month?year=${at.year}&month=${at.month}`);
	const data = (await res.json()) as { data: { days: { lines: MonthLine[] }[] } };
	return data.data.days
		.flatMap((day) => day.lines)
		.filter((line) => line.kind === "card_payment")
		.map((line) => line.amount);
}

/**
 * A card that closes on the 28th and is due on the 25th of the next month, so the Statement that
 * closes this month is paid next month. Its only charge is a $3,342.96 deck.
 */
async function seedDeck(page: Page) {
	await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 2_000_000,
	});
	const card = await createAccount(page, {
		name: "Amex",
		type: "credit",
		displayGroup: "credit",
		currentBalance: 334_296,
	});
	await page.request.patch(`${API}/accounts/${card}`, {
		data: { inDebtPlan: false, statementCloseDay: 28, paymentDueDay: 25 },
	});
	const deck = await addTransaction(page, {
		name: "Deck",
		amount: -334_296,
		date: daysAgo(1),
		bankAccountId: card,
	});
	return { card, deck };
}

/** The close month that bills the first installment: this month, unless the 28th has passed. */
function firstCloseMonth() {
	return new Date().getUTCDate() < 28 ? monthOffset(0) : monthOffset(1);
}

test("a card purchase in installments bills one installment per Statement", async ({ page }) => {
	const { card, deck } = await seedDeck(page);
	const first = firstCloseMonth();
	const firstPayment = monthOffset(first.month === monthOffset(0).month ? 1 : 2);
	expect(await cardPayments(page, firstPayment)).toEqual([-334_296]);

	const saved = await page.request.put(`${API}/transactions/${deck}/installments`, {
		data: { count: 24, firstMonth: first.ym },
	});
	expect(saved.status()).toBe(200);
	expect(((await saved.json()) as { data: Plan }).data).toMatchObject({
		count: 24,
		installmentAmount: 13_929,
		total: 334_296,
	});
	expect(await cardPayments(page, firstPayment)).toEqual([-13_929]);

	const plans = (
		(await (await page.request.get(`${API}/accounts/${card}/installments`)).json()) as {
			data: Plan[];
		}
	).data;
	expect(plans).toEqual([
		expect.objectContaining({ transactionId: deck, name: "Deck", count: 24, number: 1 }),
	]);

	await page.request.put(`${API}/transactions/${deck}/installments`, {
		data: { count: 24, firstMonth: first.ym, installmentAmount: 14_500 },
	});
	expect(await cardPayments(page, firstPayment)).toEqual([-14_500]);

	expect((await page.request.delete(`${API}/transactions/${deck}/installments`)).status()).toBe(
		200,
	);
	expect(await cardPayments(page, firstPayment)).toEqual([-334_296]);
});

test("only a card purchase of the User's own takes an installment plan", async ({ page }) => {
	const { card, deck } = await seedDeck(page);
	const month = firstCloseMonth().ym;
	for (const count of [1, 61]) {
		const res = await page.request.put(`${API}/transactions/${deck}/installments`, {
			data: { count, firstMonth: month },
		});
		expect(res.status(), String(count)).toBe(400);
	}
	const refund = await addTransaction(page, {
		name: "Refund",
		amount: 5_000,
		date: daysAgo(1),
		bankAccountId: card,
	});
	const onRefund = await page.request.put(`${API}/transactions/${refund}/installments`, {
		data: { count: 3, firstMonth: month },
	});
	expect(onRefund.status()).toBe(400);
	const checking = await createAccount(page, {
		name: "Other checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 0,
	});
	const bill = await addTransaction(page, {
		name: "Bill",
		amount: -5_000,
		date: daysAgo(1),
		bankAccountId: checking,
	});
	const onChecking = await page.request.put(`${API}/transactions/${bill}/installments`, {
		data: { count: 3, firstMonth: month },
	});
	expect(onChecking.status()).toBe(400);

	const context = await page.context().browser()?.newContext();
	if (!context) throw new Error("No browser");
	const other = await context.newPage();
	await signUp(other);
	const theirs = await other.request.put(`${API}/transactions/${deck}/installments`, {
		data: { count: 3, firstMonth: month },
	});
	expect(theirs.status()).toBe(404);
	expect((await other.request.get(`${API}/accounts/${card}/installments`)).status()).toBe(404);
	await context.close();
});

test("pay in installments from the transaction drawer; the feed and card show the plan", async ({
	page,
}) => {
	const { card, deck } = await seedDeck(page);
	await page.request.put(`${API}/transactions/${deck}/installments`, {
		data: { count: 24, firstMonth: monthOffset(-4).ym },
	});
	await page.goto("/transactions");
	const feed = page.getByRole("list", { name: "Transactions" });
	await expect(feed.getByRole("button", { name: /Deck, Installment 5 of 24/ })).toBeVisible();

	await page.request.delete(`${API}/transactions/${deck}/installments`);
	await page.reload();
	await feed.getByRole("button", { name: /Deck/ }).click({ position: { x: 60, y: 12 } });
	const drawer = page.getByRole("dialog");
	await drawer.getByRole("button", { name: "More actions" }).click();
	await page.getByRole("menuitem", { name: "Pay in installments" }).click();
	await drawer.getByLabel("Number of installments").fill("24");
	await drawer.getByRole("button", { name: "Save plan" }).click();
	await expect(page.getByText("Installment plan saved")).toBeVisible();
	await expect(drawer.getByText(/Installment 1 of 24 · \$139\.29\/mo · ends/)).toBeVisible();
	await page.keyboard.press("Escape");

	await page.goto("/accounts");
	await page.getByRole("button", { name: /Amex/ }).first().click();
	const plans = page.getByRole("dialog", { name: "Amex" }).getByRole("region", {
		name: "Installments",
	});
	await expect(plans).toContainText("Deck");
	await expect(plans).toContainText("1/24");
	expect(card).toBeTruthy();
});
