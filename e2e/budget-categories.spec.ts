import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";

const API = "http://localhost:3000/api";
const MONTH = "2025-03";

type Category = { id: string; name: string; kind: string; budgetGroup: string | null };
type ForecastRow = { id: string; name: string; categoryId: string | null };
type ForecastSection = { id: string; type: string; rows: ForecastRow[] };

async function json<T>(res: { status(): number; json(): Promise<unknown> }, status: number) {
	expect(res.status()).toBe(status);
	return ((await res.json()) as { data: T }).data;
}

async function categories(page: Page) {
	return json<Category[]>(await page.request.get(`${API}/categories`), 200);
}

async function categoryId(page: Page, name: string) {
	const found = (await categories(page)).find((row) => row.name === name);
	if (!found) throw new Error(`No category ${name}`);
	return found.id;
}

async function plan(page: Page, category: string, amount: number) {
	await json(
		await page.request.post(`${API}/budgets`, {
			data: { categoryId: category, month: `${MONTH}-01`, amount },
		}),
		201,
	);
}

async function sections(page: Page) {
	return json<ForecastSection[]>(await page.request.get(`${API}/forecast/sections?year=2025`), 200);
}

async function forecastRows(page: Page) {
	return (await sections(page)).flatMap((section) =>
		section.rows.map((row) => ({ name: row.name, type: section.type, categoryId: row.categoryId })),
	);
}

async function addDatedLine(page: Page, category: string, name: string) {
	const fixed = (await sections(page)).find((section) => section.type === "fixed_expense");
	await json(
		await page.request.post(`${API}/forecast/rows`, {
			data: { sectionId: fixed?.id, name, categoryId: category, dayOfMonth: 5 },
		}),
		201,
	);
}

function budget(page: Page) {
	const main = page.getByRole("main");
	return {
		group: (name: string) => main.getByRole("region", { name }),
		planned: (name: string) => main.getByRole("textbox", { name: `${name} planned` }),
		async choose(category: string, item: string) {
			await main.getByRole("button", { name: `Options for ${category}` }).click();
			await page.getByRole("menuitem", { name: item }).click();
		},
	};
}

test("a group's add button creates a Category in that group", async ({ page }) => {
	await page.goto(`/budget?month=${MONTH}`);
	const { group, planned } = budget(page);

	await group("Fixed").getByRole("button", { name: "Add category to Fixed" }).click();
	const form = page.getByRole("dialog", { name: "New category" });
	await expect(form.getByLabel("Budget group")).toHaveText("Fixed");
	await form.getByLabel("Name").fill("Internet");
	await form.getByRole("button", { name: "Create category" }).click();
	await expect(page.getByText("Internet created")).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(group("Fixed").getByLabel("Internet planned")).toHaveValue("$0.00");

	await planned("Internet").fill("60");
	await planned("Internet").press("Enter");
	await expect(planned("Internet")).toHaveValue("$60.00");

	await group("Income").getByRole("button", { name: "Add category to Income" }).click();
	await expect(form.getByLabel("Kind")).toHaveText("Income");
	await form.getByLabel("Name").fill("Salary");
	await form.getByRole("button", { name: "Create category" }).click();
	await expect(form.getByRole("alert")).toContainText("A Category with that name already exists");
});

test("a Category is renamed and moved to another group from its row, keeping its plan", async ({
	page,
}) => {
	await plan(page, await categoryId(page, "Dining"), 30_000);
	await page.goto(`/budget?month=${MONTH}`);
	const { group, planned, choose } = budget(page);

	await choose("Dining", "Edit");
	const form = page.getByRole("dialog", { name: "Edit category" });
	await expect(form.getByLabel("Name")).toHaveValue("Dining");
	await form.getByLabel("Name").fill("Eating out");
	await form.getByLabel("Budget group").click();
	await page.getByRole("option", { name: "Fixed" }).click();
	await form.getByRole("button", { name: "Save category" }).click();
	await expect(page.getByText("Eating out updated")).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);

	await expect(group("Fixed").getByLabel("Eating out planned")).toHaveValue("$300.00");
	await expect(planned("Dining")).toHaveCount(0);

	await planned("Eating out").fill("100");
	await planned("Eating out").press("Enter");
	await expect(planned("Eating out")).toHaveValue("$100.00");
	await page.reload();
	await expect(planned("Eating out")).toHaveValue("$100.00");
});

test("deleting a Category from its row asks first, then takes it off the Budget", async ({
	page,
}) => {
	const dining = await categoryId(page, "Dining");
	await plan(page, dining, 30_000);
	await json(
		await page.request.post(`${API}/transactions`, {
			data: { name: "Bistro", amount: -5_000, date: `${MONTH}-10`, categoryId: dining },
		}),
		201,
	);
	await page.goto(`/budget?month=${MONTH}`);
	const { planned, choose, group } = budget(page);

	await choose("Dining", "Delete");
	const confirm = page.getByRole("alertdialog");
	await expect(confirm).toContainText(
		"Delete Dining? Its transactions move to Uncategorized and its budget is removed.",
	);
	await confirm.getByRole("button", { name: "Cancel" }).click();
	await expect(planned("Dining")).toHaveValue("$300.00");

	await choose("Dining", "Delete");
	await confirm.getByRole("button", { name: "Delete" }).click();
	await expect(page.getByText("Dining deleted")).toBeVisible();
	await expect(planned("Dining")).toHaveCount(0);
	await expect(
		group("Non-Monthly").getByRole("listitem").filter({ hasText: "Uncategorized" }),
	).toContainText("$50.00");
});

test("Uncategorized can be edited but not deleted", async ({ page }) => {
	await page.goto(`/budget?month=${MONTH}`);
	await page.getByRole("button", { name: "Options for Uncategorized" }).click();
	await expect(page.getByRole("menuitem", { name: "Edit" })).toBeVisible();
	await expect(page.getByRole("menuitem", { name: "Delete" })).toHaveCount(0);
});

test("a Category's own plan line follows its name, kind, and deletion; other lines stay", async ({
	page,
}) => {
	const dining = await categoryId(page, "Dining");
	await plan(page, dining, 30_000);
	await addDatedLine(page, dining, "Supper club");

	const patch = (data: Record<string, unknown>) =>
		page.request.patch(`${API}/categories/${dining}`, { data });
	await json(await patch({ name: "Catering", kind: "income" }), 200);
	const renamed = await forecastRows(page);
	expect(renamed).toContainEqual({ name: "Catering", type: "revenue", categoryId: dining });
	expect(renamed.map((row) => row.name)).not.toContain("Dining");
	expect(renamed.map((row) => row.name)).toContain("Supper club");

	const lines = await json<{ name: string; sectionType: string }[]>(
		await page.request.get(`${API}/budgets/lines?year=2025&month=3`),
		200,
	);
	expect(lines).toEqual([expect.objectContaining({ name: "Catering", sectionType: "revenue" })]);

	expect((await patch({ name: "Groceries" })).status()).toBe(400);
	expect((await forecastRows(page)).map((row) => row.name)).toContain("Catering");

	expect((await page.request.delete(`${API}/categories/${dining}`)).status()).toBe(200);
	const left = await forecastRows(page);
	expect(left.map((row) => row.name)).not.toContain("Catering");
	expect(left.find((row) => row.name === "Supper club")?.categoryId).toBeNull();
});

test("another User cannot edit or delete someone else's Category or its plan", async ({ page }) => {
	const dining = await categoryId(page, "Dining");
	await plan(page, dining, 30_000);
	const other = await page.context().browser()?.newContext();
	if (!other) throw new Error("No browser");
	const otherPage = await other.newPage();
	await signUp(otherPage);
	const url = `${API}/categories/${dining}`;
	expect((await otherPage.request.patch(url, { data: { name: "Mine" } })).status()).toBe(404);
	expect((await otherPage.request.delete(url)).status()).toBe(404);
	await other.close();
	expect((await forecastRows(page)).map((row) => row.name)).toContain("Dining");
});

test("editing a Category opens a small card by its row, with no color to pick", async ({
	page,
}) => {
	await page.goto(`/budget?month=${MONTH}`);
	const { choose } = budget(page);
	const row = page
		.getByRole("main")
		.getByRole("listitem")
		.filter({ has: page.getByRole("button", { name: "Options for Dining" }) });
	await choose("Dining", "Edit");
	const form = page.getByRole("dialog", { name: "Edit category" });
	await expect(form.getByLabel("Name")).toBeFocused();
	await expect(form.getByLabel("Color")).toHaveCount(0);

	const rowBox = await row.boundingBox();
	const formBox = await form.boundingBox();
	if (!rowBox || !formBox) throw new Error("Nothing on screen");
	const isUnder = Math.abs(formBox.y - (rowBox.y + rowBox.height)) < 24;
	const isOver = Math.abs(formBox.y + formBox.height - rowBox.y) < 24;
	expect(isUnder || isOver).toBe(true);
	expect(formBox.width).toBeLessThan(360);

	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await choose("Dining", "Edit");
	await expect(form).toBeVisible();
	await page.getByRole("heading", { name: "Budget", level: 1 }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a new Category gets a color of its own for the charts, and keeps it when edited", async ({
	page,
}) => {
	const create = async (name: string) =>
		json<{ id: string; color: string }>(
			await page.request.post(`${API}/categories`, { data: { name } }),
			201,
		);
	const pets = await create("Pets");
	const hobbies = await create("Hobbies");
	expect(pets.color).toMatch(/^#[0-9A-F]{6}$/);
	expect(hobbies.color).not.toBe(pets.color);
	const renamed = await json<{ color: string }>(
		await page.request.patch(`${API}/categories/${pets.id}`, { data: { name: "Dogs" } }),
		200,
	);
	expect(renamed.color).toBe(pets.color);
});
