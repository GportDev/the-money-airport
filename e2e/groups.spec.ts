import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";

const API = "http://localhost:3000/api";
const MARCH = { year: 2025, month: 3 };
const APRIL = { year: 2025, month: 4 };

type Category = { id: string; name: string; isGroup: boolean; isArchived: boolean };
type BudgetRow = { categoryName: string; planned: number; actual: number };
type Budget = {
	groups: { key: string; actual: number; categories: BudgetRow[] }[];
	unbudgeted: BudgetRow[];
};
type Item = {
	id: string;
	name: string;
	category: { name: string } | null;
	group: { id: string; name: string } | null;
};
type Reply = { status(): number; json(): Promise<unknown> };

async function json<T>(res: Reply, status = 200) {
	expect(res.status()).toBe(status);
	return ((await res.json()) as { data: T }).data;
}

async function categories(page: Page) {
	return json<Category[]>(await page.request.get(`${API}/categories`));
}

async function categoryId(page: Page, name: string) {
	const found = (await categories(page)).find((row) => row.name === name);
	if (!found) throw new Error(`No category ${name}`);
	return found.id;
}

async function createGroup(page: Page, name: string, extra: Record<string, unknown> = {}) {
	const created = await json<Category>(
		await page.request.post(`${API}/categories`, { data: { name, isGroup: true, ...extra } }),
		201,
	);
	return created.id;
}

async function spend(
	page: Page,
	input: { name: string; amount: number; category: string; date?: string },
) {
	const created = await json<Item>(
		await page.request.post(`${API}/transactions`, {
			data: {
				name: input.name,
				amount: input.amount,
				date: input.date ?? "2025-03-10",
				categoryId: await categoryId(page, input.category),
			},
		}),
		201,
	);
	return created.id;
}

async function join(page: Page, ids: string[], groupId: string | null) {
	return json<{ updated: number }>(
		await page.request.patch(`${API}/transactions/bulk-group`, {
			data: { transactionIds: ids, groupId },
		}),
	);
}

async function plan(page: Page, category: string, amount: number, at = MARCH) {
	const month = `${at.year}-0${at.month}-01`;
	await json(
		await page.request.post(`${API}/budgets`, { data: { categoryId: category, month, amount } }),
		201,
	);
}

async function budgetRows(page: Page, at = MARCH) {
	const month = await json<Budget>(
		await page.request.get(`${API}/budgets?year=${at.year}&month=${at.month}`),
	);
	const rows = [...month.groups.flatMap((group) => group.categories), ...month.unbudgeted];
	return new Map(rows.map((row) => [row.categoryName, row]));
}

async function transactionNames(page: Page, query: string) {
	const rows = await json<Item[]>(await page.request.get(`${API}/transactions?${query}`));
	return rows.map((row) => row.name).sort();
}

async function detail(page: Page, id: string) {
	return json<Item>(await page.request.get(`${API}/transactions/${id}`));
}

test("a grouped Transaction keeps its Category but counts only under its group", async ({
	page,
}) => {
	const travel = await createGroup(page, "Travel");
	const dining = await categoryId(page, "Dining");
	const sushi = await spend(page, { name: "Sushi in Tokyo", amount: -8_000, category: "Dining" });
	const train = await spend(page, { name: "Bullet train", amount: -12_000, category: "Transport" });
	await spend(page, { name: "Pizza at home", amount: -3_000, category: "Dining" });
	expect(await join(page, [sushi, train], travel)).toEqual({ updated: 2 });

	expect(await detail(page, sushi)).toMatchObject({
		category: { name: "Dining" },
		group: { id: travel, name: "Travel" },
	});

	const rows = await budgetRows(page);
	expect(rows.get("Travel")?.actual).toBe(20_000);
	expect(rows.get("Dining")?.actual).toBe(3_000);
	expect(rows.get("Transport")?.actual).toBe(0);

	const report = await json<{ categories: { categoryName: string; total: number }[] }>(
		await page.request.get(
			`${API}/reports/spending-by-category?dateFrom=2025-03-01&dateTo=2025-03-31`,
		),
	);
	expect(report.categories.map(({ categoryName, total }) => [categoryName, total])).toEqual([
		["Travel", 20_000],
		["Dining", 3_000],
	]);

	expect(await transactionNames(page, `countedIn=${travel}`)).toEqual([
		"Bullet train",
		"Sushi in Tokyo",
	]);
	expect(await transactionNames(page, `countedIn=${dining}`)).toEqual(["Pizza at home"]);
	expect(await transactionNames(page, `categoryId=${dining}`)).toEqual([
		"Pizza at home",
		"Sushi in Tokyo",
	]);
	expect(await transactionNames(page, `categoryId=${travel}`)).toEqual([
		"Bullet train",
		"Sushi in Tokyo",
	]);
	expect(await transactionNames(page, "grouped=false")).toEqual(["Pizza at home"]);

	await join(page, [train], null);
	expect((await budgetRows(page)).get("Transport")?.actual).toBe(12_000);
});

test("a group's plan line reads the group's spending as its actual", async ({ page }) => {
	const travel = await createGroup(page, "Travel");
	await plan(page, travel, 50_000);
	await plan(page, await categoryId(page, "Dining"), 10_000);
	const sushi = await spend(page, { name: "Sushi", amount: -8_000, category: "Dining" });
	await join(page, [sushi], travel);
	const lines = await json<{ name: string; actual: number; remaining: number }[]>(
		await page.request.get(`${API}/budgets/lines?year=2025&month=3`),
	);
	const byName = new Map(lines.map((line) => [line.name, line]));
	expect(byName.get("Travel")).toMatchObject({ actual: 8_000, remaining: 42_000 });
	expect(byName.get("Dining")).toMatchObject({ actual: 0, remaining: 10_000 });
});

test("groups and Categories cannot stand in for each other, and dates come in order", async ({
	page,
}) => {
	const travel = await createGroup(page, "Travel");
	const dining = await categoryId(page, "Dining");
	const lunch = await spend(page, { name: "Lunch", amount: -1_000, category: "Dining" });
	const patch = (data: Record<string, unknown>) =>
		page.request.patch(`${API}/transactions/${lunch}`, { data });
	expect((await patch({ categoryId: travel })).status()).toBe(400);
	expect((await patch({ groupId: dining })).status()).toBe(400);
	expect((await patch({ groupId: travel })).status()).toBe(200);
	expect((await patch({ groupId: null })).status()).toBe(200);
	expect((await detail(page, lunch)).group).toBeNull();

	for (const data of [
		{ name: "Back in time", isGroup: true, startsOn: "2025-03-10", endsOn: "2025-03-01" },
		{ name: "Half open", isGroup: true, startsOn: "2025-03-10" },
		{ name: "Not a trip", startsOn: "2025-03-01", endsOn: "2025-03-10" },
		{ name: "Income trip", isGroup: true, kind: "income" },
	]) {
		expect((await page.request.post(`${API}/categories`, { data })).status(), data.name).toBe(400);
	}
	const category = (id: string, data: Record<string, unknown>) =>
		page.request.patch(`${API}/categories/${id}`, { data });
	expect((await category(travel, { isGroup: false })).status()).toBe(400);
	expect((await category(dining, { isArchived: true })).status()).toBe(400);
	expect((await category(await categoryId(page, "Salary"), { isGroup: true })).status()).toBe(400);
	expect(
		(await category(await categoryId(page, "Uncategorized"), { isGroup: true })).status(),
	).toBe(400);
});

test("another User's group and Transactions are out of reach", async ({ page }) => {
	const travel = await createGroup(page, "Travel");
	const mine = await spend(page, { name: "Mine", amount: -1_000, category: "Dining" });
	const other = await page.context().browser()?.newContext();
	if (!other) throw new Error("No browser");
	const otherPage = await other.newPage();
	await signUp(otherPage);
	const theirs = await spend(otherPage, { name: "Theirs", amount: -1_000, category: "Dining" });
	const bulk = (transactionIds: string[], groupId: string) =>
		otherPage.request.patch(`${API}/transactions/bulk-group`, {
			data: { transactionIds, groupId },
		});
	expect((await bulk([theirs], travel)).status()).toBe(400);
	expect(
		(
			await otherPage.request.patch(`${API}/transactions/${theirs}`, { data: { groupId: travel } })
		).status(),
	).toBe(400);
	const ownGroup = await createGroup(otherPage, "Travel");
	expect(await json(await bulk([mine], ownGroup))).toEqual({ updated: 0 });
	await other.close();
	expect((await detail(page, mine)).group).toBeNull();
});

test("turning a Category into a group keeps its spending there and frees each Transaction's Category", async ({
	page,
}) => {
	const shopping = await categoryId(page, "Shopping");
	await plan(page, shopping, 40_000);
	const hat = await spend(page, { name: "Hat", amount: -2_500, category: "Shopping" });
	await json(
		await page.request.patch(`${API}/categories/${shopping}`, { data: { isGroup: true } }),
	);
	expect(await detail(page, hat)).toMatchObject({
		category: { name: "Uncategorized" },
		group: { name: "Shopping" },
	});
	expect((await budgetRows(page)).get("Shopping")).toMatchObject({
		planned: 40_000,
		actual: 2_500,
	});
});

test("deleting a group gives its Transactions back to their own Categories", async ({ page }) => {
	const travel = await createGroup(page, "Travel");
	const sushi = await spend(page, { name: "Sushi", amount: -8_000, category: "Dining" });
	await join(page, [sushi], travel);
	await json(await page.request.delete(`${API}/categories/${travel}`));
	expect(await detail(page, sushi)).toMatchObject({ category: { name: "Dining" }, group: null });
	expect((await budgetRows(page)).get("Dining")?.actual).toBe(8_000);
});

test("an archived group leaves months it has nothing in, and its plan is not copied", async ({
	page,
}) => {
	const trip = await createGroup(page, "Japan");
	await plan(page, trip, 90_000);
	await plan(page, await categoryId(page, "Dining"), 10_000);
	await json(await page.request.patch(`${API}/categories/${trip}`, { data: { isArchived: true } }));
	expect((await budgetRows(page)).get("Japan")?.planned).toBe(90_000);
	await json(
		await page.request.post(`${API}/budgets/copy-previous`, {
			data: { targetMonth: "2025-04-01" },
		}),
		201,
	);
	const april = await budgetRows(page, APRIL);
	expect(april.get("Dining")?.planned).toBe(10_000);
	expect(april.has("Japan")).toBe(false);
});

test("split parts and refunds land in the same group as the expense", async ({ page }) => {
	const travel = await createGroup(page, "Travel");
	const hotel = await spend(page, { name: "Hotel", amount: -30_000, category: "Housing" });
	await join(page, [hotel], travel);
	await json(
		await page.request.put(`${API}/transactions/${hotel}/split`, {
			data: {
				parts: [
					{ categoryId: await categoryId(page, "Housing"), amount: -20_000 },
					{ categoryId: await categoryId(page, "Dining"), amount: -10_000 },
				],
			},
		}),
	);
	const refund = await spend(page, { name: "Hotel", amount: 5_000, category: "Salary" });
	await json(
		await page.request.put(`${API}/transactions/${refund}/refund`, {
			data: { originalId: hotel },
		}),
	);
	const rows = await budgetRows(page);
	expect(rows.get("Travel")?.actual).toBe(25_000);
	expect(rows.get("Dining")?.actual).toBe(0);
	expect(rows.get("Housing")?.actual).toBe(0);
});

test("a trip made in the Budget offers the Transactions from its days", async ({ page }) => {
	await spend(page, { name: "Sushi", amount: -8_000, category: "Dining", date: "2025-03-12" });
	await spend(page, { name: "Museum", amount: -4_000, category: "Giving", date: "2025-03-15" });
	await spend(page, { name: "Rent", amount: -90_000, category: "Housing", date: "2025-03-14" });
	await spend(page, { name: "Before", amount: -1_000, category: "Dining", date: "2025-03-01" });
	await page.goto("/budget?month=2025-03");
	const main = page.getByRole("main");
	const flexible = main.getByRole("region", { name: "Flexible" });
	await flexible.getByRole("button", { name: "Add category to Flexible" }).click();

	const form = page.getByRole("dialog", { name: "New category" });
	await form.getByLabel("Name").fill("Japan");
	await form.getByLabel("Kind").click();
	await page.getByRole("option", { name: "Group", exact: true }).click();
	await form.getByLabel("Starts").fill("2025-03-10");
	await form.getByLabel("Ends").fill("2025-03-20");
	await form.getByRole("button", { name: "Create group" }).click();

	const review = page.getByRole("dialog", { name: "Add to Japan" });
	await expect(review.getByRole("button", { name: /^Sushi,/ })).toBeVisible();
	await expect(review.getByRole("button", { name: /^Rent,/ })).toBeVisible();
	await expect(review.getByRole("button", { name: /^Before,/ })).toHaveCount(0);
	await expect(review.getByRole("button", { name: "Add 0 transactions" })).toBeDisabled();
	await review.getByRole("checkbox", { name: "Select all" }).click();
	await review.getByRole("button", { name: /^Rent,/ }).click();
	await review.getByRole("button", { name: "Add 2 transactions" }).click();
	await expect(page.getByText("Added 2 transactions to Japan")).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);

	const row = (name: string) =>
		main
			.getByRole("listitem")
			.filter({ has: page.getByRole("button", { name: `Options for ${name}` }) });
	await expect(row("Japan")).toContainText("$120.00");
	await expect(row("Dining")).toContainText("$10.00");

	await main.getByRole("button", { name: /^Japan/ }).click();
	const list = page.getByRole("dialog", { name: "Japan" });
	await expect(list.getByRole("button", { name: /^Sushi,/ })).toBeVisible();
	await expect(list.getByRole("button", { name: /^Museum,/ })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(0);

	await main.getByRole("button", { name: "Options for Japan" }).click();
	await page.getByRole("menuitem", { name: "Add transactions" }).click();
	await expect(review.getByRole("button", { name: /^Rent,/ })).toBeVisible();
	await expect(review.getByRole("button", { name: /^Sushi,/ })).toHaveCount(0);
});

test("a Transaction joins a group from its drawer, and the feed shows it", async ({ page }) => {
	await createGroup(page, "Family");
	const dinner = await spend(page, { name: "Dinner", amount: -6_000, category: "Dining" });
	await page.goto("/transactions");
	await page.getByRole("button", { name: /^Dinner,/ }).click({ position: { x: 60, y: 12 } });
	const drawer = page.getByRole("dialog", { name: "Dinner" });
	await drawer.getByRole("combobox", { name: "Group" }).click();
	await page.getByRole("option", { name: "Family" }).click();
	await expect.poll(async () => (await detail(page, dinner)).group?.name).toBe("Family");
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(page.getByRole("button", { name: /^Dinner, .*Family/ })).toBeVisible();

	await page.getByRole("combobox", { name: "Category for Dinner" }).click();
	await page.getByRole("combobox", { name: "Search categories" }).fill("Family");
	await expect(page.getByRole("option", { name: "Family" })).toHaveCount(0);
});

test("Edit multiple puts many Transactions in a new group without touching their Categories", async ({
	page,
}) => {
	const lunch = await spend(page, { name: "Lunch", amount: -1_000, category: "Dining" });
	const taxi = await spend(page, { name: "Taxi", amount: -2_000, category: "Transport" });
	await page.goto("/transactions");
	await page.getByRole("button", { name: "Edit multiple" }).click();
	await page.getByRole("button", { name: /^Lunch,/ }).click();
	await page.getByRole("button", { name: /^Taxi,/ }).click();
	await page.getByRole("button", { name: "Edit 2" }).click();
	const drawer = page.getByRole("dialog", { name: "Edit 2 transactions" });
	await drawer.getByRole("button", { name: "Apply" }).click();
	await expect(drawer.getByRole("alert")).toHaveText("Pick a category or a group.");
	await drawer.getByRole("combobox", { name: "Group" }).click();
	await page.getByRole("option", { name: "New group…" }).click();
	const form = page.getByRole("dialog", { name: "New group" });
	await expect(form.getByLabel("Kind")).toHaveText("Group");
	await form.getByLabel("Name").fill("Work trip");
	await form.getByRole("button", { name: "Create group" }).click();
	await expect(drawer.getByRole("combobox", { name: "Group" })).toHaveText("Work trip");
	await drawer.getByRole("button", { name: "Apply" }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	expect(await detail(page, lunch)).toMatchObject({
		category: { name: "Dining" },
		group: { name: "Work trip" },
	});
	expect(await detail(page, taxi)).toMatchObject({
		category: { name: "Transport" },
		group: { name: "Work trip" },
	});
});
