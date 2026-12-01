import { expect, test } from "./fixtures";
import { openProfileMenu } from "./helpers/auth";

const navItems = [
	{ name: "Dashboard", path: "/" },
	{ name: "Accounts", path: "/accounts" },
	{ name: "Credit Cards", path: "/credit-cards" },
	{ name: "Transactions", path: "/transactions" },
	{ name: "Reports", path: "/reports" },
	{ name: "Budget", path: "/budget" },
	{ name: "Goals", path: "/goals" },
	{ name: "Investments", path: "/investments" },
	{ name: "Forecasting", path: "/forecast" },
] as const;

test("sidebar lists product screens in PRD order", async ({ page }) => {
	await page.goto("/");
	const nav = page.getByRole("navigation", { name: "Primary" });
	await expect(nav.getByRole("link")).toHaveText(navItems.map((item) => item.name));
});

test("each sidebar item changes the path and page title", async ({ page }) => {
	await page.goto("/");
	const nav = page.getByRole("navigation", { name: "Primary" });
	for (const item of navItems) {
		await nav.getByRole("link", { name: item.name }).click();
		await expect(page).toHaveURL(item.path);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(item.name);
	}
});

test("old Recurring links land on Budget's Recurring filter", async ({ page }) => {
	await page.goto("/recurring?month=2026-10");
	await expect(page).toHaveURL(/\/budget\?filter=recurring&month=2026-10$/);
	await expect(page.getByRole("radio", { name: "Recurring", checked: true })).toBeVisible();
	await page.goto("/recurring");
	await expect(page).toHaveURL(/\/budget\?filter=recurring$/);
});

test("old Cash Flow links land on the Forecast Month", async ({ page }) => {
	await page.goto("/cash-flow?month=2026-10");
	await expect(page).toHaveURL(/\/forecast\?tab=month&month=2026-10$/);
	await expect(page.getByRole("tab", { name: "Month", selected: true })).toBeVisible();
	await page.goto("/cash-flow");
	await expect(page).toHaveURL(/\/forecast\?tab=month$/);
});

test("Forecasting opens on the Month tab, Month first", async ({ page }) => {
	await page.goto("/forecast");
	await expect(page.getByRole("tablist", { name: "Forecast view" }).getByRole("tab")).toHaveText([
		"Month",
		"Year",
		"Debt",
	]);
	await expect(page.getByRole("tab", { name: "Month", selected: true })).toBeVisible();
	await page.getByRole("tab", { name: "Year" }).click();
	await expect(page).toHaveURL(/tab=year/);
});

test("settings opens from the profile menu, not a sidebar row or the header", async ({ page }) => {
	await page.goto("/");
	const nav = page.getByRole("navigation", { name: "Primary" });
	await expect(nav.getByRole("link", { name: "Settings" })).toHaveCount(0);
	await expect(page.locator("header").getByRole("link", { name: "Settings" })).toHaveCount(0);
	const menu = await openProfileMenu(page);
	await menu.getByRole("menuitem", { name: "Settings" }).click();
	await expect(page).toHaveURL("/settings");
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
	await expect(menu).toHaveCount(0);
});

test("the profile menu shows who is signed in and their plan", async ({ page }) => {
	await page.goto("/");
	const menu = await openProfileMenu(page);
	await expect(menu.getByText("Gabriel", { exact: true })).toBeVisible();
	await expect(menu).toContainText("@example.com");
	await expect(menu.getByText("Free", { exact: true })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(menu).toHaveCount(0);
});

test("reload on budget and back keep the shell in sync", async ({ page }) => {
	await page.goto("/");
	await page
		.getByRole("navigation", { name: "Primary" })
		.getByRole("link", { name: "Budget" })
		.click();
	await expect(page).toHaveURL("/budget");
	await page.reload();
	await expect(page).toHaveURL("/budget");
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Budget");
	await page.goBack();
	await expect(page).toHaveURL("/");
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dashboard");
});

test("unknown paths stay inside the shell", async ({ page }) => {
	await page.goto("/no-such-screen");
	await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Not found");
});
