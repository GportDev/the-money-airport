import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import {
	addTransaction,
	createAccount,
	dataOf,
	editTransaction,
	getTransaction,
	listTransactions,
} from "./helpers/books";
import { addPerson, ownPerson } from "./helpers/household";
import { chooseOption } from "./helpers/select";

const API = "http://localhost:3000/api";
/** Its first pull is empty; the next brings two Transactions, and the ones after change one, then add one. */
const LATE_TOKEN = "public-sandbox-fake-late-history";
const SYNCHRONY_QFX = path.join(__dirname, "statement-files", "synchrony-2026-10.qfx");

type Account = { id: string; name: string; usualPersonId: string | null; sharedCount: number };

async function account(page: Page, id: string) {
	const rows = await dataOf<Account[]>(await page.request.get(`${API}/accounts`));
	const found = rows.find((row) => row.id === id);
	if (!found) throw new Error(`No account ${id}`);
	return found;
}

function setUsualPerson(page: Page, accountId: string, usualPersonId: string | null) {
	return page.request.patch(`${API}/accounts/${accountId}`, { data: { usualPersonId } });
}

async function createCard(page: Page, name: string) {
	return createAccount(page, { name, type: "credit", displayGroup: "credit" });
}

async function openAccount(page: Page, name: string) {
	await page.goto("/accounts");
	await page.getByRole("button", { name: new RegExp(name) }).click();
	return page.getByRole("dialog", { name });
}

async function linkLateBank(page: Page) {
	const { item, accounts } = await dataOf<{ item: { id: string }; accounts: Account[] }>(
		await page.request.post(`${API}/plaid/exchange-token`, { data: { publicToken: LATE_TOKEN } }),
	);
	const checking = accounts[0];
	if (!checking) throw new Error("No Late Checking");
	const sync = async () => {
		expect((await page.request.post(`${API}/plaid/sync/${item.id}`)).status()).toBe(200);
	};
	return { accountId: checking.id, sync };
}

async function personOn(page: Page, name: string) {
	const row = (await listTransactions(page)).find((item) => item.name === name);
	if (!row) throw new Error(`No Transaction ${name}`);
	return row.person?.name ?? null;
}

test("with one person the drawer has no Usual person", async ({ page }) => {
	await createCard(page, "Blue Card");
	const drawer = await openAccount(page, "Blue Card");
	await expect(drawer.getByLabel("Balance")).toBeVisible();
	await expect(drawer.getByLabel("Usual person")).toHaveCount(0);
});

test("synced Transactions take the usual person until it is cleared", async ({ page }) => {
	const ana = await addPerson(page, "Ana");
	const own = await ownPerson(page);
	const { accountId, sync } = await linkLateBank(page);
	const drawer = await openAccount(page, "Late Checking");
	await expect(drawer.getByLabel("Usual person")).toHaveText("Nobody");
	await chooseOption(page, drawer.getByLabel("Usual person"), "Ana");
	await expect.poll(async () => (await account(page, accountId)).usualPersonId).toBe(ana.id);

	await sync();
	expect(await personOn(page, "fake-late-new")).toBe("Ana");
	const marked = (await listTransactions(page)).find((row) => row.name === "fake-late-new");
	await editTransaction(page, marked?.id ?? "", { personId: own.id });

	await sync();
	expect(await personOn(page, "fake-late-new")).toBe("Gabriel");

	expect((await setUsualPerson(page, accountId, null)).status()).toBe(200);
	await sync();
	expect(await personOn(page, "fake-late-new")).toBe("Gabriel");
	expect(await personOn(page, "fake-late-latest")).toBeNull();
});

test("clearing the usual person keeps what it already marked", async ({ page }) => {
	const ana = await addPerson(page, "Ana");
	const card = await createCard(page, "Blue Card");
	await setUsualPerson(page, card, ana.id);
	const before = await addTransaction(page, { name: "Shoes", amount: -5000, bankAccountId: card });
	await setUsualPerson(page, card, null);
	const after = await addTransaction(page, { name: "Hat", amount: -2000, bankAccountId: card });
	expect((await getTransaction(page, before)).person?.name).toBe("Ana");
	expect((await getTransaction(page, after)).person).toBeNull();
});

test("a Statement import marks new lines and leaves matched ones alone", async ({ page }) => {
	const ana = await addPerson(page, "Ana");
	const card = await createCard(page, "Sams Club Mastercard");
	const matched = await addTransaction(page, {
		name: "Sam's Club run",
		amount: -4000,
		date: "2026-10-03",
		bankAccountId: card,
	});
	await setUsualPerson(page, card, ana.id);
	const file = readFileSync(SYNCHRONY_QFX, "utf8");
	const url = `${API}/accounts/${card}/statement-import`;
	const { statement } = await dataOf<{ statement: unknown }>(
		await page.request.post(`${url}/preview`, { data: { file } }),
	);
	const imported = await page.request.post(url, {
		data: { file, statement, unmatchedFitIds: [] },
	});
	expect(imported.ok()).toBe(true);
	expect((await getTransaction(page, matched)).person).toBeNull();
	expect(await personOn(page, "SAMS CLUB FUEL #6612")).toBe("Ana");
});

test("marking past Transactions covers only the Shared ones on that account", async ({ page }) => {
	await addPerson(page, "Ana");
	const own = await ownPerson(page);
	const card = await createCard(page, "Blue Card");
	const shared = [
		await addTransaction(page, { name: "Shoes", amount: -5000, bankAccountId: card }),
		await addTransaction(page, { name: "Hat", amount: -2000, bankAccountId: card }),
	];
	const mine = await addTransaction(page, {
		name: "Tools",
		amount: -3000,
		bankAccountId: card,
		personId: own.id,
	});
	const elsewhere = await addTransaction(page, { name: "Cash lunch", amount: -1000 });

	const drawer = await openAccount(page, "Blue Card");
	await chooseOption(page, drawer.getByLabel("Usual person"), "Ana");
	await drawer.getByRole("button", { name: "Mark 2 past Transactions as Ana" }).click();
	const confirm = page.getByRole("alertdialog", { name: "Mark 2 past Transactions as Ana?" });
	await expect(confirm).toContainText("also covers Transactions someone set to Shared by hand");
	await confirm.getByRole("button", { name: "Mark as Ana" }).click();
	await expect(page.getByText("Marked 2 Transactions as Ana")).toBeVisible();
	await expect(drawer.getByRole("button", { name: /Mark .* past/ })).toHaveCount(0);

	for (const id of shared) expect((await getTransaction(page, id)).person?.name).toBe("Ana");
	expect((await getTransaction(page, mine)).person?.name).toBe("Gabriel");
	expect((await getTransaction(page, elsewhere)).person).toBeNull();
});

test("the add form follows the account's usual person until Person is picked", async ({ page }) => {
	const ana = await addPerson(page, "Ana");
	await setUsualPerson(page, await createCard(page, "Ana's card"), ana.id);
	await page.goto("/transactions");
	await page.getByRole("button", { name: "Add", exact: true }).click();
	const form = page.getByRole("dialog");
	const person = form.getByLabel("Person");
	await chooseOption(page, form.getByLabel("Account"), "Ana's card");
	await expect(person).toHaveText("Ana");

	await chooseOption(page, person, "Gabriel");
	await chooseOption(page, form.getByLabel("Account"), "No account");
	await chooseOption(page, form.getByLabel("Account"), "Ana's card");
	await expect(person).toHaveText("Gabriel");

	await chooseOption(page, person, "Shared");
	await form.getByLabel("Name").fill("House paint");
	await form.getByLabel("Amount").fill("40");
	await form.getByRole("button", { name: "Add transaction" }).click();
	await expect(form).toHaveCount(0);
	expect(await personOn(page, "House paint")).toBeNull();
});

test("a failed save goes back to the saved usual person", async ({ page }) => {
	await addPerson(page, "Ana");
	const card = await createCard(page, "Blue Card");
	const drawer = await openAccount(page, "Blue Card");
	await page.route(`**/api/accounts/${card}`, (route) =>
		route.fulfill({ status: 400, json: { message: "Person not found" } }),
	);
	await chooseOption(page, drawer.getByLabel("Usual person"), "Ana");
	await expect(page.getByText("Person not found")).toBeVisible();
	await expect(drawer.getByLabel("Usual person")).toHaveText("Nobody");
});

test("deleting a person clears them as usual person", async ({ page }) => {
	const ana = await addPerson(page, "Ana");
	const card = await createCard(page, "Blue Card");
	await setUsualPerson(page, card, ana.id);
	await page.request.delete(`${API}/household/people/${ana.id}`);
	expect((await account(page, card)).usualPersonId).toBeNull();
});

test("marking past Transactions needs a usual person", async ({ page }) => {
	const card = await createCard(page, "Blue Card");
	expect((await page.request.post(`${API}/accounts/${card}/mark-past`)).status()).toBe(400);
});

test("usual person stays inside one household", async ({ page, browser }) => {
	const ana = await addPerson(page, "Ana");
	const card = await createCard(page, "Blue Card");
	const id = await addTransaction(page, { name: "Shoes", amount: -5000, bankAccountId: card });
	const context = await browser.newContext({ baseURL: "http://localhost:5173" });
	const other = await context.newPage();
	await signUp(other, { name: "Bob" });
	const stranger = await addPerson(other, "Stranger");

	expect((await setUsualPerson(page, card, stranger.id)).status()).toBe(400);
	expect((await setUsualPerson(other, card, stranger.id)).status()).toBe(404);
	expect((await account(page, card)).usualPersonId).toBeNull();

	await setUsualPerson(page, card, ana.id);
	expect((await other.request.post(`${API}/accounts/${card}/mark-past`)).status()).toBe(404);
	expect((await getTransaction(page, id)).person).toBeNull();
	await context.close();
});
