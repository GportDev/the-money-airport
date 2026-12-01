import { execFileSync } from "node:child_process";
import { type Page, test as unsigned } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import { databaseName } from "./helpers/db";

const API = "http://localhost:3000/api";
const DATABASE_URL =
	process.env.DATABASE_URL ?? "postgresql://money:money@localhost:5433/money_airport";

type Row = {
	id: string;
	name: string;
	categoryId: string | null;
	recurringItemId: string | null;
	sparkline: number[];
};
type Section = { id: string; type: string; rows: Row[] };
type BudgetRow = { id: string | null; categoryName: string; planned: number };
type BudgetMonth = { groups: { key: string; categories: BudgetRow[] }[]; unbudgeted: BudgetRow[] };
type RecurringItem = { id: string; merchantName: string; nextDate: string; amount: number };

function monthAt(offset: number) {
	const now = new Date();
	const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
	const year = date.getUTCFullYear();
	const month = date.getUTCMonth() + 1;
	const ym = `${year}-${String(month).padStart(2, "0")}`;
	return { year, month, day: (day: number) => `${ym}-${String(day).padStart(2, "0")}` };
}

const NEXT = monthAt(1);

function psql(sql: string) {
	return execFileSync("docker", [
		"exec",
		"money-airport-postgres",
		"psql",
		"-U",
		"money",
		"-d",
		databaseName(),
		"-At",
		"-c",
		sql,
	])
		.toString()
		.trim();
}

function migrate(email: string) {
	execFileSync("pnpm", ["exec", "tsx", "scripts/migrate-plan-lines.ts", email], {
		cwd: "server",
		env: { ...process.env, DATABASE_URL },
	});
}

async function categoryId(page: Page, name: string) {
	const res = await page.request.get(`${API}/categories`);
	const list = ((await res.json()) as { data: { id: string; name: string }[] }).data;
	const found = list.find((row) => row.name === name);
	if (!found) throw new Error(`No ${name} Category`);
	return found.id;
}

async function sections(page: Page, year: number) {
	const res = await page.request.get(`${API}/forecast/sections?year=${year}`);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: Section[] }).data;
}

async function lines(page: Page, year: number) {
	return (await sections(page, year)).flatMap((section) => section.rows);
}

async function budgetRow(page: Page, year: number, month: number, name: string) {
	const res = await page.request.get(`${API}/budgets?year=${year}&month=${month}`);
	expect(res.status()).toBe(200);
	const data = ((await res.json()) as { data: BudgetMonth }).data;
	const found = [...data.groups.flatMap((group) => group.categories), ...data.unbudgeted].find(
		(row) => row.categoryName === name,
	);
	if (!found) throw new Error(`No ${name} row`);
	return found;
}

async function recurringItems(page: Page) {
	const res = await page.request.get(`${API}/recurring`);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: { items: RecurringItem[] } }).data.items;
}

async function createRecurring(page: Page, data: Record<string, unknown>) {
	const res = await page.request.post(`${API}/recurring`, { data });
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: { id: string } }).data.id;
}

function userIdOf(email: string) {
	return psql(`select id from "user" where email = '${email}'`);
}

unsigned(
	"migration moves Budget amounts and RecurringItems into plan lines, once, for that User only",
	async ({ page, browser }) => {
		const { email } = await signUp(page);
		const userId = userIdOf(email);
		const groceries = await categoryId(page, "Groceries");
		psql(
			`insert into budget (user_id, category_id, month, amount) values ('${userId}', '${groceries}', '2025-03-01', 40000)`,
		);
		psql(
			`insert into recurring_item (user_id, merchant_name, amount, cadence, next_date) values ('${userId}', 'Netflix', 1549, 'monthly', '${NEXT.day(15)}')`,
		);
		const gymItem = psql(
			`insert into recurring_item (user_id, merchant_name, amount, cadence, next_date) values ('${userId}', 'Gym', 4000, 'monthly', '${NEXT.day(3)}') returning id`,
		).split("\n")[0];
		const fixed = (await sections(page, NEXT.year)).find(
			(section) => section.type === "fixed_expense",
		);
		const gymRow = await page.request.post(`${API}/forecast/rows`, {
			data: { sectionId: fixed?.id, name: "Gym membership", dayOfMonth: 3 },
		});
		expect(gymRow.status()).toBe(201);
		const gymRowId = ((await gymRow.json()) as { data: { id: string } }).data.id;
		psql(`update forecast_row set recurring_item_id = '${gymItem}' where id = '${gymRowId}'`);

		const other = await browser.newContext();
		const otherPage = await other.newPage();
		const { email: otherEmail } = await signUp(otherPage);
		const otherGroceries = await categoryId(otherPage, "Groceries");
		psql(
			`insert into budget (user_id, category_id, month, amount) values ('${userIdOf(otherEmail)}', '${otherGroceries}', '2025-03-01', 99900)`,
		);

		migrate(email);

		expect((await budgetRow(page, 2025, 3, "Groceries")).planned).toBe(40000);
		const groceryLine = (await lines(page, 2025)).find((row) => row.name === "Groceries");
		expect(groceryLine?.categoryId).toBe(groceries);
		expect(groceryLine?.sparkline[2]).toBe(40000);

		const items = await recurringItems(page);
		expect(items.map((item) => item.merchantName).sort()).toEqual(["Gym", "Netflix"]);
		expect(items.find((item) => item.merchantName === "Netflix")?.nextDate).toBe(NEXT.day(15));
		expect(items.find((item) => item.merchantName === "Gym")?.id).toBe(gymRowId);

		const before = await lines(page, NEXT.year);
		expect(before.map((row) => row.name).sort()).toEqual([
			"Groceries",
			"Gym membership",
			"Netflix",
		]);
		expect(before.find((row) => row.name === "Netflix")?.sparkline[NEXT.month - 1]).toBe(1549);

		migrate(email);
		expect((await lines(page, NEXT.year)).length).toBe(before.length);
		expect((await lines(page, 2025)).find((row) => row.name === "Groceries")?.sparkline[2]).toBe(
			40000,
		);

		expect((await budgetRow(otherPage, 2025, 3, "Groceries")).planned).toBe(0);
		expect(await recurringItems(otherPage)).toEqual([]);
		await other.close();
	},
);

test("a Recurring line fills months from its cadence; an edited month keeps the edit", async ({
	page,
}) => {
	const id = await createRecurring(page, {
		merchantName: "Netflix",
		amount: 1_549,
		cadence: "monthly",
		nextDate: NEXT.day(15),
	});
	const edited = await page.request.put(`${API}/forecast/rows/${id}/amounts`, {
		data: { year: NEXT.year, amounts: { [NEXT.month]: 1_799 } },
	});
	expect(edited.status()).toBe(200);

	const after = monthAt(2);
	const line = (await lines(page, NEXT.year)).find((row) => row.id === id);
	expect(line?.sparkline[NEXT.month - 1]).toBe(1_799);
	const following = (await lines(page, after.year)).find((row) => row.id === id);
	expect(following?.sparkline[after.month - 1]).toBe(1_549);
	expect((await recurringItems(page)).find((item) => item.id === id)?.amount).toBe(1_549);
});

test("Budget plans a Category as the sum of its lines; its own line takes the rest", async ({
	page,
}) => {
	const subscriptions = await categoryId(page, "Subscriptions");
	await createRecurring(page, {
		merchantName: "Netflix",
		amount: 1_549,
		cadence: "monthly",
		nextDate: NEXT.day(15),
		categoryId: subscriptions,
	});
	expect(await budgetRow(page, NEXT.year, NEXT.month, "Subscriptions")).toMatchObject({
		id: null,
		planned: 1_549,
	});

	const res = await page.request.post(`${API}/budgets`, {
		data: { categoryId: subscriptions, month: NEXT.day(1), amount: 5_000 },
	});
	expect(res.status()).toBe(201);
	expect(((await res.json()) as { data: { amount: number } }).data.amount).toBe(5_000);
	expect((await budgetRow(page, NEXT.year, NEXT.month, "Subscriptions")).planned).toBe(5_000);
	const own = (await lines(page, NEXT.year)).find((row) => row.name === "Subscriptions");
	expect(own?.sparkline[NEXT.month - 1]).toBe(3_451);
});
