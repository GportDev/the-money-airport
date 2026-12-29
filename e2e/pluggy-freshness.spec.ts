import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import {
	ageCheck,
	cardAccount,
	cardPurchase,
	checkingAccount,
	connectBank,
	noonOn,
	PluggyApp,
	pixSent,
	refreshPluggy,
} from "./helpers/pluggy";
import { daysAgo } from "./helpers/snapshots";

const API = "http://localhost:3000/api";
const PHONE = { width: 375, height: 812 };

type Account = {
	id: string;
	name: string;
	mask: string | null;
	currentBalance: number;
	lastSyncedAt: string | null;
	pluggyConnection: { problem: string | null; accessEndsOn: string | null };
};
type Item = { id: string; name: string; amount: number; date: string; account: { id: string } };

async function accounts(page: Page) {
	const res = await page.request.get(`${API}/accounts`);
	return ((await res.json()) as { data: Account[] }).data;
}

async function feed(page: Page) {
	const res = await page.request.get(`${API}/transactions?limit=100`);
	return ((await res.json()) as { data: Item[] }).data;
}

function signIns(app: PluggyApp) {
	return app.requests().filter((request) => request === "/auth").length;
}

function hoursAgo(hours: number) {
	return new Date(Date.now() - hours * 3_600_000).toISOString();
}

/** A connected Nubank card with one purchase. */
async function connectCard(page: Page, item: Record<string, unknown> = {}) {
	const app = new PluggyApp();
	const card = cardAccount();
	const itemId = app.addBank([card], item);
	app.setTransactions(card.id, [cardPurchase({ date: noonOn(3) })]);
	const connectionId = await connectBank(page, app, itemId);
	return { app, card, itemId, connectionId };
}

async function openUpdate(page: Page, bank = "Nubank") {
	await page.goto("/accounts");
	await page.getByRole("button", { name: "Update connection" }).first().click();
	const drawer = page.getByRole("dialog", { name: `Update ${bank}` });
	await expect(drawer.getByLabel("Item ID")).toBeVisible();
	return drawer;
}

function endAccess(app: PluggyApp, itemId: string) {
	app.change(() => {
		const { item } = app.bank(itemId);
		item.status = "LOGIN_ERROR";
		item.error = { code: "USER_AUTHORIZATION_EXPIRED", message: "expired" };
	});
}

test("opening the app after 7 hours brings new Transactions without a reload", async ({ page }) => {
	const { app, card, connectionId } = await connectCard(page);
	app.setTransactions(card.id, [cardPurchase({ description: "Livraria" })]);
	ageCheck(connectionId, 7);
	await page.goto("/transactions");
	await expect(page.getByRole("button", { name: /^Livraria/ })).toBeVisible();
});

test("opening the app 2 hours after a check asks Pluggy nothing", async ({ page }) => {
	const { app, connectionId } = await connectCard(page);
	ageCheck(connectionId, 2);
	const before = app.requests().length;
	const checked = page.waitForResponse((res) => res.url().endsWith("/pluggy/check"));
	await page.goto("/transactions");
	expect((await checked).ok()).toBe(true);
	expect(app.requests()).toHaveLength(before);
});

test("Refresh all checks even right after a check", async ({ page }) => {
	const { app } = await connectCard(page);
	const before = signIns(app);
	await page.goto("/accounts");
	await page.getByRole("button", { name: "Refresh all" }).click();
	await expect(page.getByText("Accounts refreshed")).toBeVisible();
	expect(signIns(app)).toBe(before + 1);
});

test("two tabs opened together run one check", async ({ page, context }) => {
	const { app, connectionId } = await connectCard(page);
	const second = await context.newPage();
	ageCheck(connectionId, 7);
	const before = signIns(app);
	const checks = [page, second].map((tab) =>
		tab.waitForResponse((res) => res.url().endsWith("/pluggy/check")),
	);
	await Promise.all([page.goto("/accounts"), second.goto("/accounts")]);
	await Promise.all(checks);
	expect(signIns(app)).toBe(before + 1);
});

test("a failed check shows no toast, and the account says when the bank was last read", async ({
	page,
}) => {
	const { app, connectionId } = await connectCard(page, { lastUpdatedAt: hoursAgo(98) });
	app.change((state) => {
		state.isDown = true;
	});
	ageCheck(connectionId, 7);
	await page.goto("/accounts");
	await expect(page.getByText("Nubank was last read 4 days ago.")).toBeVisible();
	await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
	expect((await accounts(page))[0]?.currentBalance).toBe(185_040);

	app.change((state) => {
		state.isDown = false;
		for (const { item } of Object.values(state.items)) item.lastUpdatedAt = hoursAgo(1);
	});
	await page.getByRole("button", { name: "Refresh all" }).click();
	await expect(page.getByText("Nubank was last read 4 days ago.")).toHaveCount(0);
});

test("an account shows when its bank was read, not when the app asked", async ({ page }) => {
	await connectCard(page, { lastUpdatedAt: hoursAgo(20.5) });
	await refreshPluggy(page);
	await page.goto("/accounts");
	await expect(page.getByRole("button", { name: /Cartão Platinum/ })).toContainText("20h ago");
});

test("warns from 30 days before the authorization ends, and never for the year 9999", async ({
	page,
}) => {
	const { app, itemId } = await connectCard(page);
	expect((await accounts(page))[0]?.pluggyConnection).toMatchObject({
		problem: null,
		accessEndsOn: null,
	});
	for (const [days, isShown] of [
		[31, false],
		[30, true],
	] as const) {
		app.change(() => {
			app.bank(itemId).item.consentExpiresAt = `${daysAgo(-days)}T15:00:00.000Z`;
		});
		await refreshPluggy(page);
		await page.goto("/accounts");
		await expect(page.getByRole("button", { name: /Cartão Platinum/ })).toBeVisible();
		const warning = page.getByText(/^Access ends \w{3} \d+\. Renew it in Pluggy Passport\.$/);
		await expect(warning).toHaveCount(isShown ? 1 : 0);
	}
});

test("a renewed bank with a new Item ID carries on with its history and the User's edits", async ({
	page,
}) => {
	const app = new PluggyApp();
	const checking = checkingAccount();
	const card = cardAccount();
	const itemId = app.addBank([checking, card]);
	app.setTransactions(checking.id, [pixSent({ amount: 80, date: noonOn(4) })]);
	app.setTransactions(card.id, [
		cardPurchase({ description: "Café", amount: 10, date: noonOn(2) }),
		cardPurchase({ description: "Café", amount: 10, date: noonOn(3) }),
		cardPurchase({ description: "Mercado", amount: 200, date: noonOn(5) }),
		cardPurchase({ description: "Antiga", amount: 30, date: noonOn(100) }),
	]);
	await connectBank(page, app, itemId);
	const before = await feed(page);
	const coffee = before.find((row) => row.name === "Café" && row.date === daysAgo(3));
	const market = before.find((row) => row.name === "Mercado");
	if (!coffee || !market) throw new Error("Not synced");
	await page.request.patch(`${API}/transactions/${coffee.id}`, { data: { name: "Coffee" } });
	const categories = (
		(await (await page.request.get(`${API}/categories`)).json()) as {
			data: { id: string; name: string }[];
		}
	).data;
	const idOf = (name: string) => categories.find((row) => row.name === name)?.id;
	const split = await page.request.put(`${API}/transactions/${market.id}/split`, {
		data: {
			parts: [
				{ categoryId: idOf("Groceries"), amount: -15_000 },
				{ categoryId: idOf("Shopping"), amount: -5_000 },
			],
		},
	});
	expect(split.ok()).toBe(true);
	const edited = await feed(page);
	const accountsBefore = await accounts(page);

	endAccess(app, itemId);
	await refreshPluggy(page);
	const newItemId = app.renewBank(itemId);
	await page.goto("/accounts");
	await expect(page.getByText("Pluggy lost access to Nubank.")).toHaveCount(2);
	const drawer = await openUpdate(page);
	await drawer.getByLabel("Item ID").fill(newItemId);
	await drawer.getByRole("button", { name: "Update connection" }).click();
	await expect(page.getByText("Nubank updated")).toBeVisible();
	await expect(page.getByText("Pluggy lost access to Nubank.")).toHaveCount(0);

	expect(await feed(page)).toEqual(edited);
	expect((await accounts(page)).map((row) => row.id)).toEqual(accountsBefore.map((row) => row.id));
});

test("losing access keeps the old balances and Transactions", async ({ page }) => {
	const { app, card, itemId } = await connectCard(page);
	const before = await feed(page);
	endAccess(app, itemId);
	app.setTransactions(card.id, []);
	await refreshPluggy(page);
	expect(await feed(page)).toEqual(before);
	expect((await accounts(page))[0]).toMatchObject({
		currentBalance: 185_040,
		pluggyConnection: { problem: "access_lost" },
	});
});

test("asks which card is which when two share the last 4 digits", async ({ page }) => {
	await page.setViewportSize(PHONE);
	const app = new PluggyApp();
	const gold = cardAccount({ name: "Cartão Gold", balance: 100 });
	const black = cardAccount({ name: "Cartão Black", balance: 200 });
	const itemId = app.addBank([gold, black]);
	app.setTransactions(gold.id, [cardPurchase({ description: "No Gold", amount: 11 })]);
	app.setTransactions(black.id, [cardPurchase({ description: "No Black", amount: 22 })]);
	await connectBank(page, app, itemId);
	const before = await feed(page);
	endAccess(app, itemId);
	await refreshPluggy(page);
	const newItemId = app.renewBank(itemId);

	const drawer = await openUpdate(page);
	await drawer.getByLabel("Item ID").fill(newItemId);
	await drawer.getByRole("button", { name: "Update connection" }).click();
	const match = drawer.getByRole("form", { name: "Match accounts" });
	await expect(match.getByRole("button", { name: "Update connection" })).toBeDisabled();
	for (const name of ["Gold", "Black"]) {
		await match.getByRole("combobox", { name: new RegExp(`Cartão ${name}`) }).click();
		await page.getByRole("option", { name: new RegExp(`Cartão ${name}`) }).click();
	}
	await match.getByRole("button", { name: "Update connection" }).click();
	await expect(page.getByText("Nubank updated")).toBeVisible();
	expect(await feed(page)).toEqual(before);
});

test("refuses an Item ID from another bank or one already in use", async ({ page }) => {
	const { app, itemId } = await connectCard(page);
	const c6 = app.addBank([cardAccount({ number: "9999" })]);
	const stranger = app.addBank([cardAccount({ number: "8888" })]);
	await connectBank(page, app, c6, "C6");
	endAccess(app, itemId);
	await refreshPluggy(page);
	const before = [await accounts(page), await feed(page)];

	const drawer = await openUpdate(page);
	for (const [id, message] of [
		[stranger, "This connection has none of your Nubank accounts."],
		[c6, "This connection is already used for C6."],
		[itemId, "Pluggy has no access to this bank yet."],
	] as const) {
		await drawer.getByLabel("Item ID").fill(id);
		await drawer.getByRole("button", { name: "Update connection" }).click();
		await expect(drawer.getByRole("alert")).toContainText(message);
	}
	expect([await accounts(page), await feed(page)]).toEqual(before);
});

test("new credentials bring back every bank the old ones stopped", async ({ page }) => {
	const { app } = await connectCard(page);
	const c6 = app.addBank([checkingAccount({ name: "Conta C6" })]);
	await connectBank(page, app, c6, "C6");
	const newSecret = "a-new-secret";
	app.change((state) => {
		state.clientSecret = newSecret;
	});
	await refreshPluggy(page);
	await page.goto("/accounts");
	await expect(page.getByText("Your Pluggy secret no longer works.")).toHaveCount(2);

	await page.getByRole("button", { name: "Replace Pluggy credentials" }).first().click();
	const drawer = page.getByRole("dialog", { name: "Pluggy credentials" });
	await drawer.getByLabel("Client ID").fill(app.clientId);
	await drawer.getByLabel("Client Secret").fill(newSecret);
	await drawer.getByRole("button", { name: "Save credentials" }).click();
	await expect(page.getByText("Pluggy credentials saved")).toBeVisible();
	await expect(page.getByText("Your Pluggy secret no longer works.")).toHaveCount(0);
});

test("a disconnected bank is not checked", async ({ page }) => {
	const { app, connectionId } = await connectCard(page);
	await page.request.delete(`${API}/pluggy/connections/${connectionId}`);
	ageCheck(connectionId, 7);
	const before = app.requests().length;
	const res = await page.request.post(`${API}/pluggy/check`);
	expect(((await res.json()) as { data: unknown }).data).toEqual({ checked: 0 });
	expect(app.requests()).toHaveLength(before);
});

test("another User can neither check nor update a connection", async ({ page, browser }) => {
	const { app, itemId, connectionId } = await connectCard(page);
	const context = await browser.newContext();
	const other = await context.newPage();
	await signUp(other);
	await other.request.put(`${API}/pluggy/credentials`, { data: app.credentials });
	ageCheck(connectionId, 7);
	const before = await accounts(page);
	const checked = await other.request.post(`${API}/pluggy/check`);
	expect(((await checked.json()) as { data: unknown }).data).toEqual({ checked: 0 });
	for (const path of ["renew", "sync"]) {
		const res = await other.request.post(`${API}/pluggy/connections/${connectionId}/${path}`, {
			data: { itemId },
		});
		expect(res.status(), path).toBe(404);
	}
	expect(await accounts(page)).toEqual(before);
	await context.close();
});
