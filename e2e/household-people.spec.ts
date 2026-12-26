import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import { addPerson, getHousehold, ownPerson } from "./helpers/household";

const API = "http://localhost:3000/api";
const MAX_PEOPLE = 10;

async function openHousehold(page: Page) {
	await page.goto("/settings");
	const section = page.getByRole("region", { name: "Household" });
	await expect(section.getByRole("list", { name: "People" })).toBeVisible();
	return section;
}

function people(section: ReturnType<Page["getByRole"]>) {
	return section.getByRole("list", { name: "People" }).getByRole("listitem");
}

test("a new User is the only person, tagged You and without Delete", async ({ page }) => {
	const section = await openHousehold(page);
	await expect(people(section)).toHaveCount(1);
	await expect(section.getByRole("textbox", { name: "Name of Gabriel" })).toHaveValue("Gabriel");
	await expect(people(section).getByText("You", { exact: true })).toBeVisible();
	await expect(section.getByRole("button", { name: /^Delete/ })).toHaveCount(0);
	await expect(
		section.getByText("Add the people you share Money with. They don't need a login."),
	).toBeVisible();
});

test("an added person is listed and still there after reload", async ({ page }) => {
	const section = await openHousehold(page);
	await section.getByRole("button", { name: "Add person" }).click();
	const field = section.getByRole("textbox", { name: "New person's name" });
	await field.fill("Ana");
	await field.press("Enter");
	await expect(people(section)).toHaveCount(2);
	await page.reload();
	await expect(section.getByRole("textbox", { name: "Name of Ana" })).toHaveValue("Ana");
	await expect(
		section.getByText("Add the people you share Money with. They don't need a login."),
	).toHaveCount(0);
});

test("Escape cancels adding a person", async ({ page }) => {
	const section = await openHousehold(page);
	await section.getByRole("button", { name: "Add person" }).click();
	const field = section.getByRole("textbox", { name: "New person's name" });
	await field.fill("Ana");
	await field.press("Escape");
	await expect(field).toHaveCount(0);
	await expect(people(section)).toHaveCount(1);
});

test("a duplicate name shows a field error and keeps the typed text", async ({ page }) => {
	await addPerson(page, "Ana");
	const section = await openHousehold(page);
	await section.getByRole("button", { name: "Add person" }).click();
	const field = section.getByRole("textbox", { name: "New person's name" });
	await field.fill("ana");
	await section.getByRole("button", { name: "Add", exact: true }).click();
	await expect(section.getByRole("alert")).toHaveText("ana is already in the household");
	await expect(field).toHaveValue("ana");
	await expect(people(section)).toHaveCount(2);
});

test("a name must be 1 to 50 characters", async ({ page }) => {
	for (const name of ["   ", "a".repeat(51)]) {
		const res = await page.request.post(`${API}/household/people`, { data: { name } });
		expect(res.status()).toBe(400);
	}
	expect((await getHousehold(page)).people).toHaveLength(1);
});

test("a household has at most 10 people", async ({ page }) => {
	for (let index = 1; index < MAX_PEOPLE; index++) await addPerson(page, `Person ${index}`);
	const res = await page.request.post(`${API}/household/people`, { data: { name: "One more" } });
	expect(res.status()).toBe(400);
	expect(((await res.json()) as { message: string }).message).toContain("10 people");
	expect((await getHousehold(page)).people).toHaveLength(MAX_PEOPLE);
});

test("a renamed person keeps the new name after reload", async ({ page }) => {
	await addPerson(page, "Ana");
	const section = await openHousehold(page);
	const field = section.getByRole("textbox", { name: "Name of Ana" });
	const saved = page.waitForResponse((res) => res.request().method() === "PATCH");
	await field.fill("Ana Maria");
	await field.press("Enter");
	expect((await saved).status()).toBe(200);
	await page.reload();
	await expect(section.getByRole("textbox", { name: "Name of Ana Maria" })).toBeVisible();
});

test("a failed rename goes back to the old name with the API message", async ({ page }) => {
	await addPerson(page, "Ana");
	const section = await openHousehold(page);
	const field = section.getByRole("textbox", { name: "Name of Ana" });
	await field.fill("gabriel");
	await field.press("Enter");
	await expect(page.getByText("gabriel is already in the household")).toBeVisible();
	await expect(field).toHaveValue("Ana");
});

test("renaming your own person leaves the profile name alone", async ({ page }) => {
	const own = await ownPerson(page);
	const res = await page.request.patch(`${API}/household/people/${own.id}`, {
		data: { name: "Gabe" },
	});
	expect(res.status()).toBe(200);
	await page.goto("/settings");
	await expect(page.getByRole("region", { name: "Profile" }).getByLabel("Name")).toHaveValue(
		"Gabriel",
	);
});

test("a deleted person leaves the list", async ({ page }) => {
	await addPerson(page, "Ana");
	const section = await openHousehold(page);
	await section.getByRole("button", { name: "Delete Ana" }).click();
	const dialog = page.getByRole("alertdialog", { name: "Delete Ana?" });
	await dialog.getByRole("button", { name: "Delete" }).click();
	await expect(page.getByText("Ana deleted")).toBeVisible();
	await expect(people(section)).toHaveCount(1);
});

test("your own person cannot be deleted", async ({ page }) => {
	const own = await ownPerson(page);
	const res = await page.request.delete(`${API}/household/people/${own.id}`);
	expect(res.status()).toBe(400);
	expect((await getHousehold(page)).people).toHaveLength(1);
});

test("a failed load shows Try again", async ({ page }) => {
	await page.route(/\/api\/household$/, (route) =>
		route.fulfill({ status: 500, json: { message: "Boom" } }),
	);
	await page.goto("/settings");
	const alert = page.getByRole("alert").filter({ hasText: "Could not load your household." });
	await expect(alert).toBeVisible();
	await page.unroute(/\/api\/household$/);
	await alert.getByRole("button", { name: "Try again" }).click();
	await expect(
		page.getByRole("region", { name: "Household" }).getByRole("list", { name: "People" }),
	).toBeVisible();
});

test("one User cannot see, rename, or delete another User's people", async ({ page, browser }) => {
	const ana = await addPerson(page, "Ana");
	const context = await browser.newContext({ baseURL: "http://localhost:5173" });
	const other = await context.newPage();
	await signUp(other, { name: "Bob" });
	expect((await getHousehold(other)).people.map((person) => person.name)).toEqual(["Bob"]);
	const url = `${API}/household/people/${ana.id}`;
	expect((await other.request.patch(url, { data: { name: "Mine" } })).status()).toBe(404);
	expect((await other.request.delete(url)).status()).toBe(404);
	expect((await getHousehold(page)).people.map((person) => person.name)).toEqual([
		"Gabriel",
		"Ana",
	]);
	await context.close();
});
