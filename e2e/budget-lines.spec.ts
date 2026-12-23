import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { daysAgo } from "./helpers/snapshots";

const API = "http://localhost:3000/api";

function monthAt(offset: number) {
	const now = new Date();
	const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
	const year = date.getUTCFullYear();
	const month = date.getUTCMonth() + 1;
	const ym = `${year}-${String(month).padStart(2, "0")}`;
	return { year, month, ym, day: (day: number) => `${ym}-${String(day).padStart(2, "0")}` };
}

const NEXT = monthAt(1);
const AFTER = monthAt(2);

/** Same calendar rule as the server: clamp to the last day of a shorter month. */
function addMonths(date: string, months: number) {
	const [year, month, day] = date.split("-").map(Number) as [number, number, number];
	const target = new Date(Date.UTC(year, month - 1 + months, 1));
	const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0));
	target.setUTCDate(Math.min(day, last.getUTCDate()));
	return target.toISOString().slice(0, 10);
}

async function categoryId(page: Page, name: string) {
	const res = await page.request.get(`${API}/categories`);
	const list = ((await res.json()) as { data: { id: string; name: string }[] }).data;
	const found = list.find((row) => row.name === name);
	if (!found) throw new Error(`No ${name} Category`);
	return found.id;
}

async function createRecurring(page: Page, data: Record<string, unknown>) {
	const res = await page.request.post(`${API}/recurring`, { data });
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: { id: string } }).data.id;
}

async function plannedIn(page: Page, at: { year: number; month: number }, lineId: string) {
	const res = await page.request.get(`${API}/budgets/lines?year=${at.year}&month=${at.month}`);
	const lines = ((await res.json()) as { data: { lineId: string; planned: number }[] }).data;
	return lines.find((line) => line.lineId === lineId)?.planned ?? 0;
}

test("a Category's drawer lists its lines with the Recurring label and status, not a lone own line", async ({
	page,
}) => {
	await createRecurring(page, {
		merchantName: "Rent",
		amount: 150_000,
		cadence: "monthly",
		nextDate: NEXT.day(10),
		categoryId: await categoryId(page, "Housing"),
	});
	await page.request.post(`${API}/budgets`, {
		data: { categoryId: await categoryId(page, "Groceries"), month: NEXT.day(1), amount: 40_000 },
	});
	await page.goto(`/budget?month=${NEXT.ym}`);
	const main = page.getByRole("main");
	await expect(main.getByRole("button", { name: /Housing/ })).toContainText("$1,500.00");
	await expect(main.getByText("Rent", { exact: true })).toHaveCount(0);

	await main.getByRole("button", { name: /Housing/ }).click();
	const housing = page
		.getByRole("dialog", { name: "Housing" })
		.getByRole("list", { name: "Housing lines" });
	await expect(housing.getByRole("button", { name: /Rent, on the 10th, Recurring/ })).toContainText(
		"Upcoming",
	);
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(0);

	await main.getByRole("button", { name: /Groceries/ }).click();
	const groceries = page.getByRole("dialog", { name: "Groceries" });
	await expect(groceries.getByLabel("Planned")).toHaveValue("400.00");
	await expect(groceries.getByRole("list", { name: "Groceries lines" })).toHaveCount(0);
	const res = await page.request.get(`${API}/budgets/lines?year=${NEXT.year}&month=${NEXT.month}`);
	const lines = ((await res.json()) as { data: { name: string; status: string }[] }).data;
	expect(lines.find((line) => line.name === "Groceries")?.status).toBe("spending");
});

test("the Recurring filter adds a Recurring line and shows the month's total", async ({ page }) => {
	await page.goto(`/budget?filter=recurring&month=${NEXT.ym}`);
	const main = page.getByRole("main");
	await expect(main.getByText("No recurring bills this month")).toBeVisible();
	await main.getByRole("button", { name: "Add line" }).last().click();

	const drawer = page.getByRole("dialog", { name: "Add line" });
	await drawer.getByRole("button", { name: "Add line" }).click();
	await expect(drawer.getByRole("alert")).toHaveText("Enter a name.");
	await drawer.getByLabel("Name").fill("Gym");
	await drawer.getByLabel("Category").click();
	await page.getByRole("option", { name: "Healthcare" }).click();
	await drawer.getByLabel("Amount").fill("40");
	await drawer.getByLabel("Day of month").fill("15");
	await drawer.getByRole("checkbox", { name: "Recurring" }).click();
	await drawer.getByRole("button", { name: "Add line" }).click();

	await expect(page.getByText("Gym added")).toBeVisible();
	const recurring = main.getByRole("region", { name: "Recurring" });
	await expect(
		recurring.getByRole("button", { name: /Gym, on the 15th, Recurring/ }),
	).toBeVisible();
	await expect(recurring).toContainText("$40.00");
});

test("a line drawer marks paid, skips this month only, and deletes after confirming", async ({
	page,
}) => {
	const netflix = await createRecurring(page, {
		merchantName: "Netflix",
		amount: 1_549,
		cadence: "monthly",
		nextDate: NEXT.day(15),
		categoryId: await categoryId(page, "Subscriptions"),
	});
	await createRecurring(page, {
		merchantName: "iCloud",
		amount: 299,
		cadence: "monthly",
		nextDate: NEXT.day(5),
		categoryId: await categoryId(page, "Subscriptions"),
	});
	await page.goto(`/budget?month=${NEXT.ym}`);
	await page
		.getByRole("main")
		.getByRole("button", { name: /Subscriptions/ })
		.click();
	const lines = page
		.getByRole("dialog", { name: "Subscriptions" })
		.getByRole("list", { name: "Subscriptions lines" });

	await lines.getByRole("button", { name: /Netflix/ }).click();
	let drawer = page.getByRole("dialog", { name: "Netflix" });
	await drawer.getByRole("button", { name: "Mark paid" }).click();
	await expect(page.getByText("Netflix marked paid")).toBeVisible();
	await expect(drawer.getByRole("button", { name: "Undo mark paid" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(drawer).toBeHidden();
	await expect(lines.getByRole("button", { name: /Netflix/ })).toContainText("Paid");

	await lines.getByRole("button", { name: /Netflix/ }).click();
	drawer = page.getByRole("dialog", { name: "Netflix" });
	await drawer.getByRole("button", { name: "Skip this month" }).click();
	await expect(page.getByText(/Netflix skipped for/)).toBeVisible();
	expect(await plannedIn(page, NEXT, netflix)).toBe(0);
	expect(await plannedIn(page, AFTER, netflix)).toBe(1_549);

	await lines.getByRole("button", { name: /iCloud/ }).click();
	await page
		.getByRole("dialog", { name: "iCloud" })
		.getByRole("button", { name: "Delete line" })
		.click();
	await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
	await expect(page.getByText("iCloud deleted")).toBeVisible();
	await expect(lines.getByRole("button", { name: /Netflix/ })).toBeVisible();
	await expect(lines.getByRole("button", { name: /iCloud/ })).toHaveCount(0);
});

test("Add line from a Category's drawer returns to it with the new line", async ({ page }) => {
	await page.goto(`/budget?month=${NEXT.ym}`);
	await page
		.getByRole("main")
		.getByRole("button", { name: /Healthcare/ })
		.click();
	const category = page.getByRole("dialog", { name: "Healthcare" });
	await category.getByRole("button", { name: "Add line to Healthcare" }).click();

	const add = page.getByRole("dialog", { name: "Add line" });
	await add.getByLabel("Name").fill("Dentist");
	await add.getByLabel("Amount").fill("90");
	await add.getByLabel("Day of month").fill("12");
	await add.getByRole("button", { name: "Add line" }).click();

	await expect(page.getByText("Dentist added")).toBeVisible();
	await expect(
		category
			.getByRole("list", { name: "Healthcare lines" })
			.getByRole("button", { name: /Dentist/ }),
	).toContainText("$90.00");
	await expect(category.getByLabel("Planned")).toHaveValue("90.00");
});

test("a detected charge becomes a Recurring line and leaves the banner", async ({ page }) => {
	const created = await page.request.post(`${API}/accounts`, {
		data: { name: "Checking", type: "checking", displayGroup: "cash", currentBalance: 500_000 },
	});
	const checking = ((await created.json()) as { data: { id: string } }).data.id;
	for (const days of [65, 35, 5]) {
		await page.request.post(`${API}/transactions`, {
			data: { name: "Netflix", amount: -1_549, date: daysAgo(days), bankAccountId: checking },
		});
	}
	const due = addMonths(daysAgo(5), 1).slice(0, 7);
	await page.goto(`/budget?filter=recurring&month=${due}`);
	const banner = page.getByRole("region", { name: "Found 1 recurring charge" });
	await banner.getByRole("button", { name: "Add Netflix as Recurring line" }).click();
	await expect(page.getByText("Netflix added as Recurring")).toBeVisible();
	await expect(page.getByRole("region", { name: /recurring charge/ })).toHaveCount(0);
	await expect(page.getByRole("region", { name: "Recurring" })).toContainText("Netflix");
});

test("a skipped line's drawer stays closed when moving to the next month", async ({ page }) => {
	await createRecurring(page, {
		merchantName: "Netflix",
		amount: 1_549,
		cadence: "monthly",
		nextDate: NEXT.day(15),
		categoryId: await categoryId(page, "Subscriptions"),
	});
	await page.goto(`/budget?month=${NEXT.ym}`);
	const subscriptions = page.getByRole("main").getByRole("button", { name: /Subscriptions/ });
	await subscriptions.click();
	const category = page.getByRole("dialog", { name: "Subscriptions" });
	await category.getByRole("button", { name: /Netflix/ }).click();
	await page
		.getByRole("dialog", { name: "Netflix" })
		.getByRole("button", { name: "Skip this month" })
		.click();
	await expect(category).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(0);

	const nextLines = page.waitForResponse(
		(res) =>
			res.url().includes(`/budgets/lines?year=${AFTER.year}&month=${AFTER.month}`) && res.ok(),
	);
	await page.getByRole("button", { name: "Next month" }).click();
	await nextLines;
	await expect(subscriptions).toContainText("$15.49");
	await expect(page.getByRole("dialog")).toHaveCount(0);
});
