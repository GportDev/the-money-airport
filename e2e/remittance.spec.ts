import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import { seedFxRate } from "./helpers/fx";
import { daysAgo } from "./helpers/snapshots";

const API = "http://localhost:3000/api";
const RATE = 5.56;
const FIXED_FEE = 499;
const FEE_BPS = 110;

type Remittance = {
	short: number;
	rate: number;
	send: number;
	receive: number;
	sendDate: string;
	arrivalDate: string;
};
type Month = {
	currency: string;
	remittance: Remittance | null;
	days: { date: string; lines: { name: string; amount: number }[] }[];
};

function nextMonth() {
	const now = new Date();
	const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
	const year = date.getUTCFullYear();
	const month = date.getUTCMonth() + 1;
	return { year, month, ym: `${year}-${String(month).padStart(2, "0")}` };
}

async function createAccount(page: Page, data: Record<string, unknown>) {
	const res = await page.request.post(`${API}/accounts`, { data });
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: { id: string } }).data.id;
}

async function month(page: Page, currency: string) {
	const at = nextMonth();
	const res = await page.request.get(
		`${API}/forecast/month?year=${at.year}&month=${at.month}&currency=${currency}`,
	);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: Month }).data;
}

/** Dollars in checking, nothing in Reais, and a R$3,945.29 bill planned in Reais next month. */
async function seedShortReais(page: Page) {
	seedFxRate("USD", "BRL", String(RATE));
	seedFxRate("BRL", "USD", String(1 / RATE));
	const usd = await createAccount(page, {
		name: "Checking",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 1_000_000,
	});
	const brl = await createAccount(page, {
		name: "Nubank",
		type: "checking",
		displayGroup: "cash",
		currentBalance: 0,
		isoCurrencyCode: "BRL",
	});
	const at = nextMonth();
	const sections = (
		(await (await page.request.get(`${API}/forecast/sections?year=${at.year}`)).json()) as {
			data: { id: string; type: string }[];
		}
	).data;
	const row = await page.request.post(`${API}/forecast/rows`, {
		data: {
			sectionId: sections.find((section) => section.type === "fixed_expense")?.id,
			name: "Brazil card",
			dayOfMonth: 10,
			bankAccountId: brl,
		},
	});
	const rowId = ((await row.json()) as { data: { id: string } }).data.id;
	await page.request.put(`${API}/forecast/rows/${rowId}/amounts`, {
		data: { year: at.year, amounts: { [at.month]: 394_529 } },
	});
	await page.request.patch(`${API}/settings`, {
		data: { remittanceFixedFee: FIXED_FEE, remittanceFeeBps: FEE_BPS },
	});
	return { usd, brl };
}

function received(send: number) {
	return Math.round(((send - FIXED_FEE) / (1 + FEE_BPS / 10_000)) * RATE);
}

test("a Reais shortfall says how many dollars to send at today's rate plus fees", async ({
	page,
}) => {
	await seedShortReais(page);
	const reais = await month(page, "BRL");
	expect(reais.remittance).toMatchObject({ short: 394_529, rate: RATE, send: 72_300 });
	expect(reais.remittance?.receive).toBe(received(72_300));
	expect((await month(page, "USD")).remittance).toBeNull();
});

test("planning the transfer puts dollars out and Reais in on their days", async ({ page }) => {
	await seedShortReais(page);
	const at = nextMonth();
	const res = await page.request.post(`${API}/forecast/remittances`, {
		data: {
			currency: "BRL",
			send: 72_300,
			sendDate: `${at.ym}-03`,
			arrivalDate: `${at.ym}-04`,
		},
	});
	expect(res.status()).toBe(201);
	const dollars = await month(page, "USD");
	expect(dollars.days.flatMap((day) => day.lines.map((line) => [day.date, line.amount]))).toEqual([
		[`${at.ym}-03`, -72_300],
	]);
	const reais = await month(page, "BRL");
	expect(
		reais.days.flatMap((day) => day.lines.map((line) => [day.date, line.amount])),
	).toContainEqual([`${at.ym}-04`, received(72_300)]);
	expect(reais.remittance).toBeNull();

	const bad = await page.request.post(`${API}/forecast/remittances`, {
		data: { currency: "USD", send: 1_000, sendDate: `${at.ym}-03`, arrivalDate: `${at.ym}-04` },
	});
	expect(bad.status()).toBe(400);
});

test("linking the dollar debit and the Reais credit records the effective rate", async ({
	page,
}) => {
	const { usd, brl } = await seedShortReais(page);
	const add = async (data: Record<string, unknown>) => {
		const res = await page.request.post(`${API}/transactions`, { data });
		return ((await res.json()) as { data: { id: string } }).data.id;
	};
	const out = await add({ name: "Wise", amount: -72_300, date: daysAgo(2), bankAccountId: usd });
	const into = await add({
		name: "Wise BRL",
		amount: 394_870,
		date: daysAgo(1),
		bankAccountId: brl,
	});
	const sameCurrency = await add({
		name: "Coffee",
		amount: -500,
		date: daysAgo(1),
		bankAccountId: usd,
	});

	const linked = await page.request.post(`${API}/transactions/${out}/link-transfer`, {
		data: { otherId: into },
	});
	expect(linked.status()).toBe(201);
	const detail = (
		(await (await page.request.get(`${API}/transactions/${into}`)).json()) as {
			data: { tags: string[]; linkedTransfer: { id: string; effectiveRate: number } | null };
		}
	).data;
	expect(detail.tags).toEqual(["transfer"]);
	expect(detail.linkedTransfer?.id).toBe(out);
	expect(detail.linkedTransfer?.effectiveRate).toBeCloseTo(394_870 / 72_300, 4);

	const sameRes = await page.request.post(`${API}/transactions/${out}/link-transfer`, {
		data: { otherId: sameCurrency },
	});
	expect(sameRes.status()).toBe(400);

	const context = await page.context().browser()?.newContext();
	if (!context) throw new Error("No browser");
	const other = await context.newPage();
	await signUp(other);
	const theirs = await other.request.post(`${API}/transactions/${out}/link-transfer`, {
		data: { otherId: into },
	});
	expect(theirs.status()).toBe(404);
	await context.close();
});

test("Month: the Reais callout plans the transfer from a dialog", async ({ page }) => {
	await seedShortReais(page);
	const at = nextMonth();
	await page.goto(`/forecast?tab=month&month=${at.ym}&currency=BRL`);
	const callout = page.getByRole("region", { name: "Cover from dollars" });
	await expect(callout).toContainText("Send about $723.00 to cover R$3,945.29");
	await callout.getByRole("button", { name: "Plan transfer" }).click();
	const dialog = page.getByRole("dialog", { name: "Plan transfer" });
	await dialog.getByRole("button", { name: "Plan it" }).click();
	await expect(page.getByText("Transfer planned")).toBeVisible();
	await expect(callout).toHaveCount(0);
});
