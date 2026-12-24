import { expect, test } from "./fixtures";

const withPanel = ["/accounts", "/budget", "/goals"];
const withoutPanel = ["/", "/transactions", "/reports", "/investments", "/forecast", "/settings"];

test("the expanded footer shows the Free plan over the User's name, beside the avatar", async ({
	page,
}) => {
	await page.goto("/");
	const sidebar = page.getByRole("complementary", { name: "Workspace" });
	const profile = sidebar.getByRole("button", { name: "Profile" });
	const avatar = await profile.getByText("G", { exact: true }).boundingBox();
	const name = await profile.getByText("Gabriel", { exact: true }).boundingBox();
	const plan = await profile.getByText("Free", { exact: true }).boundingBox();
	if (!avatar || !name || !plan) throw new Error("Footer not laid out");
	expect(plan.y + plan.height).toBeLessThanOrEqual(name.y);
	expect(plan.x).toBeGreaterThan(avatar.x + avatar.width);
	expect(name.x).toBeGreaterThan(avatar.x + avatar.width);
	await profile.hover();
	await expect(page.getByRole("tooltip")).toHaveCount(0);
	await expect(page.getByText("Trial")).toHaveCount(0);
	await expect(page.getByText("AI Assistant")).toHaveCount(0);
	await expect(page.getByText("Help", { exact: true })).toHaveCount(0);
});

test("the collapsed footer keeps the Free plan over the avatar, with the name in a tooltip", async ({
	page,
}) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Collapse sidebar" }).click();
	const sidebar = page.getByRole("complementary", { name: "Workspace" });
	await expect(sidebar).toHaveCSS("width", "64px");
	await expect(sidebar.getByText("Free", { exact: true })).toBeVisible();
	const profile = sidebar.getByRole("button", { name: "Profile" });
	await expect(profile).toHaveText("G");
	await profile.hover();
	await expect(page.getByRole("tooltip")).toHaveText("Gabriel");
});

test("sidebar collapse still navigates", async ({ page }) => {
	await page.goto("/");
	const sidebar = page.getByRole("complementary", { name: "Workspace" });
	await expect(sidebar).toHaveCSS("width", "168px");
	await page.getByRole("button", { name: "Collapse sidebar" }).click();
	await expect(sidebar).toHaveCSS("width", "64px");
	await page
		.getByRole("navigation", { name: "Primary" })
		.getByRole("link", { name: "Accounts" })
		.click();
	await expect(page).toHaveURL("/accounts");
});

test("a collapsed sidebar names each item in a tooltip", async ({ page }) => {
	await page.goto("/");
	const nav = page.getByRole("navigation", { name: "Primary" });
	await nav.getByRole("link", { name: "Accounts" }).hover();
	await expect(page.getByRole("tooltip")).toHaveCount(0);

	await page.getByRole("button", { name: "Collapse sidebar" }).click();
	await nav.getByRole("link", { name: "Reports" }).hover();
	await expect(page.getByRole("tooltip")).toHaveText("Reports");
});

test("the sidebar shows the round mark, with the app name in text only when expanded", async ({
	page,
}) => {
	await page.goto("/");
	const sidebar = page.getByRole("complementary", { name: "Workspace" });
	const mark = sidebar.getByRole("img", { name: "Money Airport" });
	const name = sidebar.getByText("Money Airport", { exact: true });
	await expect(mark).toHaveAttribute("src", "/logo-mark.png");
	await expect(name).toHaveCSS("opacity", "1");

	await page.getByRole("button", { name: "Collapse sidebar" }).click();
	await expect(mark).toHaveAttribute("src", "/logo-mark.png");
	await expect(name).toHaveCSS("opacity", "0");
});

test("the expanded sidebar fits its widest line without clipping", async ({ page }) => {
	await page.goto("/");
	const sidebar = page.getByRole("complementary", { name: "Workspace" });
	const box = await sidebar.boundingBox();
	const name = await sidebar.getByText("Money Airport", { exact: true }).boundingBox();
	if (!box || !name) throw new Error("Sidebar not laid out");
	const gap = box.x + box.width - (name.x + name.width);
	expect(gap).toBeGreaterThanOrEqual(12);
	expect(gap).toBeLessThanOrEqual(24);
});

test("an expanded sidebar row keeps its icon and name on one line", async ({ page }) => {
	await page.goto("/");
	const link = page
		.getByRole("navigation", { name: "Primary" })
		.getByRole("link", { name: "Credit Cards" });
	const icon = await link.locator("svg").boundingBox();
	const label = await link.getByText("Credit Cards").boundingBox();
	if (!icon || !label) throw new Error("Credit Cards link not laid out");
	expect(label.x).toBeGreaterThan(icon.x + icon.width);
	expect(Math.abs(label.y + label.height / 2 - (icon.y + icon.height / 2))).toBeLessThanOrEqual(2);
});

test("the current page's sidebar row is highlighted", async ({ page }) => {
	await page.goto("/accounts");
	const nav = page.getByRole("navigation", { name: "Primary" });
	await expect(nav.getByRole("link", { name: "Accounts" })).toHaveCSS("font-weight", "500");
	await expect(nav.getByRole("link", { name: "Goals" })).toHaveCSS("font-weight", "400");
});

test("the sidebar animates its width and centers icons when collapsed", async ({ page }) => {
	await page.goto("/");
	const sidebar = page.getByRole("complementary", { name: "Workspace" });
	await expect(sidebar).toHaveCSS("transition-property", "width");
	await page.getByRole("button", { name: "Collapse sidebar" }).click();
	await expect(sidebar).toHaveCSS("width", "64px");
	const link = page
		.getByRole("navigation", { name: "Primary" })
		.getByRole("link", { name: "Goals" });
	const box = await link.boundingBox();
	const icon = await link.locator("svg").boundingBox();
	if (!box || !icon) throw new Error("Goals link not laid out");
	const left = icon.x - box.x;
	const right = box.x + box.width - (icon.x + icon.width);
	expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
});

test("right summary panel only on accounts, budget, and goals", async ({ page }) => {
	for (const path of withPanel) {
		await page.goto(path);
		await expect(page.getByRole("complementary", { name: "Summary" })).toBeVisible();
	}
	for (const path of withoutPanel) {
		await page.goto(path);
		await expect(page.getByRole("complementary", { name: "Summary" })).toHaveCount(0);
	}
});

test("main column is not a spreadsheet grid", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("grid")).toHaveCount(0);
	await expect(
		page.getByRole("main").getByRole("heading", { name: "Connect an account" }),
	).toBeVisible();
});

test("narrow viewport uses a 64px sidebar", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	await expect(page.getByRole("complementary", { name: "Workspace" })).toHaveCSS("width", "64px");
});

test("sidebar and header stay put while only the page content scrolls", async ({ page }) => {
	for (const viewport of [
		{ width: 1280, height: 600 },
		{ width: 390, height: 600 },
	]) {
		await page.setViewportSize(viewport);
		await page.goto("/accounts");
		const content = page.getByTestId("page-scroll");
		// Make sure there is something to scroll, whatever the page holds.
		await content.evaluate((element) => {
			const spacer = document.createElement("div");
			spacer.style.height = "2000px";
			element.querySelector("main")?.append(spacer);
		});
		await page.mouse.move(viewport.width - 40, viewport.height / 2);
		await page.mouse.wheel(0, 1200);
		await expect.poll(() => content.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
		expect(await page.evaluate(() => window.scrollY)).toBe(0);
		const sidebar = await page.getByRole("complementary", { name: "Workspace" }).boundingBox();
		expect(sidebar).toMatchObject({ y: 0, height: viewport.height });
		expect((await page.locator("header").boundingBox())?.y).toBe(0);
	}
});
