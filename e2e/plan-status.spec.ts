import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";

const API = "http://localhost:3000/api";

type LineMonth = {
	lineId: string;
	name: string;
	status: "paid" | "late" | "upcoming" | "spending";
	planned: number;
	actual: number;
	remaining: number;
	matchedTransactionIds: string[];
	isMarkedPaid: boolean;
};

function monthAt(offset: number) {
	const now = new Date();
	const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
	const year = date.getUTCFullYear();
	const month = date.getUTCMonth() + 1;
	const ym = `${year}-${String(month).padStart(2, "0")}`;
	return { year, month, day: (day: number) => `${ym}-${String(day).padStart(2, "0")}` };
}

const LAST = monthAt(-1);
const NEXT = monthAt(1);

async function json<T>(res: { status(): number; json(): Promise<unknown> }, status: number) {
	expect(res.status()).toBe(status);
	return ((await res.json()) as { data: T }).data;
}

async function categoryId(page: Page, name: string) {
	const list = await json<{ id: string; name: string }[]>(
		await page.request.get(`${API}/categories`),
		200,
	);
	const found = list.find((row) => row.name === name);
	if (!found) throw new Error(`No ${name} Category`);
	return found.id;
}

async function sectionId(page: Page, type: string) {
	const list = await json<{ id: string; type: string }[]>(
		await page.request.get(`${API}/forecast/sections?year=${LAST.year}`),
		200,
	);
	const found = list.find((section) => section.type === type);
	if (!found) throw new Error(`No ${type} section`);
	return found.id;
}

async function account(page: Page) {
	const created = await json<{ id: string }>(
		await page.request.post(`${API}/accounts`, {
			data: { name: "Checking", type: "checking", displayGroup: "cash", currentBalance: 500_000 },
		}),
		201,
	);
	return created.id;
}

async function datedLine(
	page: Page,
	input: { name: string; category: string; day: number | null; amount: number },
) {
	const row = await json<{ id: string }>(
		await page.request.post(`${API}/forecast/rows`, {
			data: {
				sectionId: await sectionId(page, "fixed_expense"),
				name: input.name,
				categoryId: await categoryId(page, input.category),
				dayOfMonth: input.day,
			},
		}),
		201,
	);
	await json(
		await page.request.put(`${API}/forecast/rows/${row.id}/amounts`, {
			data: { year: LAST.year, amounts: { [LAST.month]: input.amount } },
		}),
		200,
	);
	return row.id;
}

async function spend(
	page: Page,
	input: { name: string; amount: number; date: string; category?: string; bankAccountId: string },
) {
	const created = await json<{ id: string }>(
		await page.request.post(`${API}/transactions`, {
			data: {
				name: input.name,
				amount: input.amount,
				date: input.date,
				bankAccountId: input.bankAccountId,
				...(input.category ? { categoryId: await categoryId(page, input.category) } : {}),
			},
		}),
		201,
	);
	return created.id;
}

async function lines(page: Page, at = LAST) {
	return json<LineMonth[]>(
		await page.request.get(`${API}/budgets/lines?year=${at.year}&month=${at.month}`),
		200,
	);
}

function named(list: LineMonth[], name: string) {
	const found = list.find((line) => line.name === name);
	if (!found) throw new Error(`No ${name} line`);
	return found;
}

test("a Recurring bill is Paid when its merchant's Transaction posts", async ({ page }) => {
	const checking = await account(page);
	const rent = await json<{ id: string }>(
		await page.request.post(`${API}/recurring`, {
			data: { merchantName: "Rent", amount: 150_000, cadence: "monthly", nextDate: LAST.day(10) },
		}),
		201,
	);
	await page.request.put(`${API}/forecast/rows/${rent.id}/amounts`, {
		data: { year: LAST.year, amounts: { [LAST.month]: 150_000 } },
	});
	const tx = await spend(page, {
		name: "Rent",
		amount: -150_000,
		date: LAST.day(9),
		bankAccountId: checking,
	});
	expect(named(await lines(page), "Rent")).toMatchObject({
		status: "paid",
		actual: 150_000,
		remaining: 0,
		matchedTransactionIds: [tx],
	});
});

test("dated lines match their Category within 10% and 7 days, else read Late once past", async ({
	page,
}) => {
	const checking = await account(page);
	await datedLine(page, { name: "Electricity", category: "Utilities", day: 16, amount: 16_000 });
	const water = await datedLine(page, {
		name: "Water",
		category: "Utilities",
		day: 16,
		amount: 5_000,
	});
	await json(
		await page.request.put(`${API}/forecast/rows/${water}/amounts`, {
			data: { year: NEXT.year, amounts: { [NEXT.month]: 5_000 } },
		}),
		200,
	);
	await spend(page, {
		name: "Power Co",
		amount: -17_100,
		date: LAST.day(18),
		category: "Utilities",
		bankAccountId: checking,
	});
	const list = await lines(page);
	expect(named(list, "Electricity")).toMatchObject({ status: "paid", remaining: 0 });
	expect(named(list, "Water")).toMatchObject({ status: "late", actual: 0, remaining: 5_000 });
	expect(named(await lines(page, NEXT), "Water")).toMatchObject({ status: "upcoming" });
});

test("one Transaction pays only one of two lines it could match", async ({ page }) => {
	const checking = await account(page);
	await datedLine(page, { name: "Car insurance", category: "Insurance", day: 5, amount: 10_000 });
	await datedLine(page, { name: "Home insurance", category: "Insurance", day: 5, amount: 10_000 });
	await spend(page, {
		name: "Insurer",
		amount: -10_000,
		date: LAST.day(5),
		category: "Insurance",
		bankAccountId: checking,
	});
	const statuses = (await lines(page)).map((line) => line.status).sort();
	expect(statuses).toEqual(["late", "paid"]);
});

test("no-day lines share their Category's spending by planned amount", async ({ page }) => {
	const checking = await account(page);
	await datedLine(page, { name: "Dining extra", category: "Dining", day: null, amount: 10_000 });
	await json(
		await page.request.post(`${API}/budgets`, {
			data: { categoryId: await categoryId(page, "Dining"), month: LAST.day(1), amount: 40_000 },
		}),
		201,
	);
	await json(
		await page.request.post(`${API}/budgets`, {
			data: {
				categoryId: await categoryId(page, "Groceries"),
				month: LAST.day(1),
				amount: 40_000,
			},
		}),
		201,
	);
	for (const [category, amount] of [
		["Dining", -30_000],
		["Groceries", -15_000],
	] as const) {
		await spend(page, {
			name: category,
			amount,
			date: LAST.day(12),
			category,
			bankAccountId: checking,
		});
	}
	const list = await lines(page);
	expect(named(list, "Groceries")).toMatchObject({
		status: "spending",
		actual: 15_000,
		remaining: 25_000,
	});
	expect(named(list, "Dining")).toMatchObject({ planned: 30_000, remaining: 7_500 });
	expect(named(list, "Dining extra")).toMatchObject({ planned: 10_000, remaining: 2_500 });
});

test("Mark paid sets Paid with no Transaction, and only the owner can", async ({
	page,
	browser,
}) => {
	const cleaner = await datedLine(page, {
		name: "Cleaner",
		category: "Housing",
		day: 20,
		amount: 8_000,
	});
	expect(named(await lines(page), "Cleaner").status).toBe("late");

	const other = await browser.newContext();
	const otherPage = await other.newPage();
	await signUp(otherPage);
	const theirChecking = await account(otherPage);
	await spend(otherPage, {
		name: "Cleaner",
		amount: -8_000,
		date: LAST.day(20),
		category: "Housing",
		bankAccountId: theirChecking,
	});
	expect(await lines(otherPage)).toEqual([]);
	const theirs = await otherPage.request.post(`${API}/budgets/lines/${cleaner}/paid`, {
		data: { year: LAST.year, month: LAST.month },
	});
	expect(theirs.status()).toBe(404);
	await other.close();
	expect(named(await lines(page), "Cleaner").status).toBe("late");

	const marked = await json<LineMonth>(
		await page.request.post(`${API}/budgets/lines/${cleaner}/paid`, {
			data: { year: LAST.year, month: LAST.month },
		}),
		201,
	);
	expect(marked).toMatchObject({
		status: "paid",
		remaining: 0,
		matchedTransactionIds: [],
		isMarkedPaid: true,
	});
	const unmarked = await json<LineMonth>(
		await page.request.delete(
			`${API}/budgets/lines/${cleaner}/paid?year=${LAST.year}&month=${LAST.month}`,
		),
		200,
	);
	expect(unmarked.status).toBe("late");
});
