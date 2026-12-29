import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signUp } from "./helpers/auth";
import {
	cardAccount,
	checkingAccount,
	connectBank,
	OWNER_CPF,
	OWNER_NAME,
	PluggyApp,
	refreshPluggy,
} from "./helpers/pluggy";

const API = "http://localhost:3000/api";

type Account = {
	id: string;
	name: string;
	currentBalance: number;
	creditLimit: number | null;
	institutionName: string | null;
	isoCurrencyCode: string;
	mask: string | null;
	source: string;
};

async function accounts(page: Page) {
	const res = await page.request.get(`${API}/accounts`);
	return ((await res.json()) as { data: Account[] }).data;
}

async function status(page: Page) {
	const res = await page.request.get(`${API}/pluggy`);
	return ((await res.json()) as { data: { hasCredentials: boolean; connections: unknown[] } }).data;
}

async function openDrawer(page: Page) {
	await page.goto("/accounts");
	await page.getByRole("button", { name: "Add account" }).first().click();
	await page.getByRole("button", { name: "Connect a Brazilian bank" }).click();
	const drawer = page.getByRole("dialog", { name: "Connect a Brazilian bank" });
	await expect(drawer.getByLabel("Item ID")).toBeVisible();
	return drawer;
}

async function findAccounts(
	page: Page,
	input: { itemId: string; bankName?: string; app?: PluggyApp; clientSecret?: string },
) {
	const drawer = await openDrawer(page);
	if (input.app) {
		await drawer.getByLabel("Client ID").fill(input.app.clientId);
		await drawer
			.getByLabel("Client Secret")
			.fill(input.clientSecret ?? input.app.state.clientSecret);
	}
	await drawer.getByLabel("Item ID").fill(input.itemId);
	await drawer.getByLabel("Bank name").fill(input.bankName ?? "Nubank");
	await drawer.getByRole("button", { name: "Find accounts" }).click();
	return drawer;
}

test("connects a bank's checking account and card in Reais", async ({ page }) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount(), cardAccount()]);
	const drawer = await findAccounts(page, { app, itemId });
	await expect(drawer.getByRole("link", { name: "Pluggy Passport" })).toHaveAttribute(
		"href",
		"https://passport.pluggy.ai",
	);
	const found = drawer.getByRole("region", { name: "Accounts found" });
	await expect(found).toContainText("Checking · …3218 · R$51,680.00");
	await expect(found).toContainText("Credit card · …4321 · R$1,850.40");
	await found.getByRole("button", { name: "Connect" }).click();

	await expect(page.getByText("Nubank connected")).toBeVisible();
	await expect(drawer).toBeHidden();
	const checking = page.getByRole("button", { name: /Nubank · Conta Corrente · 3218/ });
	await expect(checking).toContainText("R$51,680.00");
	await expect(page.getByRole("button", { name: /Nubank · Cartão Platinum/ })).toContainText(
		"R$1,850.40",
	);
	const card = (await accounts(page)).find((row) => row.name === "Cartão Platinum");
	expect(card).toMatchObject({ source: "pluggy", creditLimit: 1_000_000, currentBalance: 185_040 });
});

test("a skipped account is offered again, until every account is added", async ({ page }) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount(), cardAccount()]);
	let drawer = await findAccounts(page, { app, itemId });
	await drawer
		.getByRole("radiogroup", { name: "Cartão Platinum: add or skip" })
		.getByRole("radio", { name: "Skip" })
		.click();
	await drawer.getByRole("button", { name: "Connect", exact: true }).click();
	await expect(page.getByText("Nubank connected")).toBeVisible();
	expect((await accounts(page)).map((row) => row.name)).toEqual(["Conta Corrente"]);

	drawer = await findAccounts(page, { itemId });
	const found = drawer.getByRole("region", { name: "Accounts found" });
	await expect(found).toContainText("Cartão Platinum");
	await expect(found).not.toContainText("Conta Corrente");
	await found.getByRole("button", { name: "Connect" }).click();
	await expect(drawer).toBeHidden();

	drawer = await findAccounts(page, { itemId });
	await expect(drawer).toContainText("All accounts from this bank are already added.");
});

test("the second bank asks only for its Item ID and name", async ({ page }) => {
	const app = new PluggyApp();
	await connectBank(page, app, app.addBank([checkingAccount()]));
	const c6 = app.addBank([cardAccount({ name: "Cartão Carbon" })]);

	const drawer = await openDrawer(page);
	await expect(drawer).toContainText("Your Pluggy credentials are saved.");
	await expect(drawer.getByLabel("Client ID")).toHaveCount(0);
	await drawer.getByLabel("Item ID").fill(c6);
	await drawer.getByLabel("Bank name").fill("C6");
	await drawer.getByRole("button", { name: "Find accounts" }).click();
	await drawer.getByRole("button", { name: "Connect", exact: true }).click();
	await expect(page.getByText("C6 connected")).toBeVisible();
	await expect(page.getByRole("button", { name: /C6 · Cartão Carbon/ })).toBeVisible();
});

test("replacing the credentials keeps the old ones until Pluggy accepts the new", async ({
	page,
}) => {
	const app = new PluggyApp();
	await connectBank(page, app, app.addBank([checkingAccount()]));
	app.change((state) => {
		state.clientSecret = "renewed-secret";
	});

	const drawer = await openDrawer(page);
	await drawer.getByRole("button", { name: "Replace Pluggy credentials" }).click();
	await drawer.getByLabel("Client ID").fill(app.clientId);
	await drawer.getByLabel("Client Secret").fill("wrong");
	await drawer.getByRole("button", { name: "Save credentials" }).click();
	await expect(drawer.getByRole("alert")).toHaveText(
		"Pluggy did not accept this Client ID and secret.",
	);
	await drawer.getByLabel("Client Secret").fill("renewed-secret");
	await drawer.getByRole("button", { name: "Save credentials" }).click();
	await expect(page.getByText("Pluggy credentials saved")).toBeVisible();

	app.change((state) => {
		const [bank] = Object.values(state.items);
		if (bank) bank.accounts = bank.accounts.map((row) => ({ ...row, balance: 10 }));
	});
	await refreshPluggy(page);
	expect((await accounts(page))[0]?.currentBalance).toBe(1_000);
});

test("wrong credentials show why, keep the form, and save nothing", async ({ page }) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount()]);
	const drawer = await findAccounts(page, { app, itemId, clientSecret: "wrong" });
	await expect(drawer.getByRole("alert")).toHaveText(
		"Pluggy did not accept this Client ID and secret.",
	);
	await expect(drawer.getByLabel("Item ID")).toHaveValue(itemId);
	await expect(drawer.getByLabel("Client Secret")).toHaveValue("wrong");
	expect(await status(page)).toEqual({ hasCredentials: false, connections: [] });
});

test("an unknown Item ID shows why and saves nothing", async ({ page }) => {
	const app = new PluggyApp();
	const drawer = await findAccounts(page, {
		app,
		itemId: "00000000-0000-4000-8000-000000000000",
	});
	await expect(drawer.getByRole("alert")).toHaveText(
		"Pluggy can't find this connection. Check that it is on under API access in Passport.",
	);
	expect(await status(page)).toEqual({ hasCredentials: false, connections: [] });
});

test("Pluggy being down shows a message to try again", async ({ page }) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount()]);
	app.change((state) => {
		state.isDown = true;
	});
	const drawer = await findAccounts(page, { app, itemId });
	await expect(drawer.getByRole("alert")).toHaveText("Could not reach Pluggy. Try again.");
});

test("a malformed Item ID or a missing name is refused before Pluggy is called", async ({
	page,
}) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount()]);
	const badId = await page.request.post(`${API}/pluggy/find`, {
		data: { itemId: "nubank", credentials: app.credentials },
	});
	expect(badId.status()).toBe(400);
	const noName = await page.request.post(`${API}/pluggy/connections`, {
		data: { itemId, bankName: " ", credentials: app.credentials, accountIds: ["x"] },
	});
	expect(noName.status()).toBe(400);
	const longKey = await page.request.put(`${API}/pluggy/credentials`, {
		data: { clientId: app.clientId, clientSecret: "x".repeat(201) },
	});
	expect(longKey.status()).toBe(400);
	expect(app.requests()).toEqual([]);
});

test("accounts with no currency or an unknown type are not added, and it says why", async ({
	page,
}) => {
	const app = new PluggyApp();
	const itemId = app.addBank([
		checkingAccount(),
		checkingAccount({ name: "Conta Global", currencyCode: null }),
		checkingAccount({ name: "Conta Salário", subtype: "PAYROLL_ACCOUNT" }),
	]);
	const drawer = await findAccounts(page, { app, itemId });
	const found = drawer.getByRole("region", { name: "Accounts found" });
	await expect(found.getByRole("listitem")).toHaveCount(1);
	await expect(found).toContainText(
		"Conta Global was not added. Pluggy did not say which currency it is in.",
	);
	await expect(found).toContainText(
		"Conta Salário was not added. This type of account is not supported yet.",
	);
});

test("Refresh all updates balances and keeps a rename and a hidden choice", async ({ page }) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount()]);
	await connectBank(page, app, itemId);
	const [account] = await accounts(page);
	await page.request.patch(`${API}/accounts/${account?.id}`, {
		data: { name: "Conta do dia a dia", isHidden: true },
	});
	app.change(() => {
		const bank = app.bank(itemId);
		bank.accounts = bank.accounts.map((row) => ({ ...row, balance: -120.55 }));
	});

	await page.goto("/accounts");
	await page.getByRole("button", { name: "Refresh all" }).click();
	await expect(page.getByText("Accounts refreshed")).toBeVisible();
	const row = page.getByRole("button", { name: /Nubank · Conta do dia a dia/ });
	await expect(row).toContainText("-R$120.55");
	await expect(row).toContainText("(hidden)");
});

test("one bank that fails stops neither the other bank nor Plaid", async ({ page }) => {
	const app = new PluggyApp();
	const broken = app.addBank([checkingAccount({ name: "Broken" })]);
	const working = app.addBank([checkingAccount({ name: "Working" })]);
	await connectBank(page, app, broken);
	await connectBank(page, app, working, "C6");
	await page.request.post(`${API}/plaid/exchange-token`, {
		data: { publicToken: "public-sandbox-fake" },
	});
	app.change((state) => {
		state.failures = [{ path: `/items/${broken}`, code: "INTERNAL_SERVER_ERROR" }];
		for (const itemId of [broken, working]) {
			const bank = app.bank(itemId);
			bank.accounts = bank.accounts.map((row) => ({ ...row, balance: 77 }));
		}
	});

	await page.goto("/accounts");
	const plaidSynced = page.waitForResponse((res) => res.url().endsWith("/plaid/sync-all"));
	await page.getByRole("button", { name: "Refresh all" }).click();
	expect(await (await plaidSynced).json()).toEqual({ data: { items: 1 } });
	await expect(page.getByText("Accounts refreshed")).toBeVisible();
	const byName = new Map((await accounts(page)).map((row) => [row.name, row.currentBalance]));
	expect(byName.get("Working")).toBe(7_700);
	expect(byName.get("Broken")).toBe(5_168_000);
});

test("a connected Reais checking account gives the Forecast Month its BRL view", async ({
	page,
}) => {
	await page.request.post(`${API}/accounts`, {
		data: { name: "US", type: "checking", displayGroup: "cash", currentBalance: 100_000 },
	});
	const app = new PluggyApp();
	await connectBank(page, app, app.addBank([checkingAccount()]));
	const now = new Date();
	const res = await page.request.get(
		`${API}/forecast/month?year=${now.getUTCFullYear()}&month=${now.getUTCMonth() + 1}&currency=BRL`,
	);
	const month = (await res.json()) as { data: { currency: string; operatingCurrencies: string[] } };
	expect(month.data.currency).toBe("BRL");
	expect([...month.data.operatingCurrencies].sort()).toEqual(["BRL", "USD"]);
});

test("a disconnected bank stops updating and keeps history until it reconnects", async ({
	page,
}) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount()]);
	await connectBank(page, app, itemId);
	await page.goto("/accounts");
	await page.getByRole("button", { name: /Nubank · Conta Corrente/ }).click();
	await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
	const confirm = page.getByRole("alertdialog");
	await expect(confirm).toContainText("Disconnect Nubank?");
	await confirm.getByRole("button", { name: "Disconnect" }).click();
	await expect(
		page.getByText(
			"Disconnected. History is kept. To end Pluggy's access to the bank, use Pluggy Passport.",
		),
	).toBeVisible();

	app.change(() => {
		const bank = app.bank(itemId);
		bank.accounts = bank.accounts.map((row) => ({ ...row, balance: 1 }));
	});
	await refreshPluggy(page);
	expect((await accounts(page))[0]?.currentBalance).toBe(5_168_000);

	await page.getByRole("button", { name: /Nubank · Conta Corrente/ }).click();
	await page.getByRole("dialog").getByRole("button", { name: "Reconnect" }).click();
	await expect(page.getByText("Nubank reconnected")).toBeVisible();
	await expect(page.getByRole("button", { name: /Nubank · Conta Corrente/ })).toContainText(
		"R$1.00",
	);
});

test("no answer holds the Client Secret, the CPF, the owner, or the full account number", async ({
	page,
}) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount()]);
	const answers = [
		await page.request.post(`${API}/pluggy/find`, {
			data: { itemId, credentials: app.credentials },
		}),
	];
	const id = await connectBank(page, app, itemId);
	answers.push(
		await page.request.get(`${API}/pluggy`),
		await page.request.post(`${API}/pluggy/connections/${id}/sync`),
		await page.request.put(`${API}/pluggy/credentials`, { data: app.credentials }),
		await page.request.get(`${API}/accounts`),
	);
	for (const answer of answers) {
		expect(answer.ok()).toBe(true);
		const body = await answer.text();
		for (const secret of [app.state.clientSecret, OWNER_CPF, OWNER_NAME, "7654321"]) {
			expect(body).not.toContain(secret);
		}
	}
});

test("another User can neither use nor change a connection", async ({ page, browser }) => {
	const app = new PluggyApp();
	const itemId = app.addBank([checkingAccount()]);
	const id = await connectBank(page, app, itemId);

	const context = await browser.newContext();
	const other = await context.newPage();
	await signUp(other);
	const own = new PluggyApp();
	const attempts = [
		await other.request.post(`${API}/pluggy/find`, {
			data: { itemId, credentials: own.credentials },
		}),
		await other.request.post(`${API}/pluggy/connections`, {
			data: { itemId, bankName: "X", credentials: own.credentials, accountIds: ["x"] },
		}),
		await other.request.post(`${API}/pluggy/connections/${id}/sync`),
		await other.request.post(`${API}/pluggy/connections/${id}/reconnect`),
		await other.request.delete(`${API}/pluggy/connections/${id}`),
	];
	expect(attempts.map((res) => res.status())).toEqual([404, 404, 404, 404, 404]);
	const withoutOwn = await other.request.post(`${API}/pluggy/find`, { data: { itemId } });
	expect(withoutOwn.status()).toBe(400);
	await other.request.put(`${API}/pluggy/credentials`, { data: own.credentials });
	await context.close();

	expect((await status(page)).connections).toEqual([{ id, bankName: "Nubank", status: "active" }]);
	await refreshPluggy(page);
	expect(app.requests().at(-1)).toContain("/v2/transactions?accountId=");
});

test("every endpoint asks for a session", async ({ playwright }) => {
	const request = await playwright.request.newContext();
	const id = "00000000-0000-4000-8000-000000000000";
	const answers = [
		await request.get(`${API}/pluggy`),
		await request.post(`${API}/pluggy/find`),
		await request.post(`${API}/pluggy/connections`),
		await request.put(`${API}/pluggy/credentials`),
		await request.post(`${API}/pluggy/sync-all`),
		await request.post(`${API}/pluggy/connections/${id}/sync`),
		await request.post(`${API}/pluggy/connections/${id}/reconnect`),
		await request.delete(`${API}/pluggy/connections/${id}`),
	];
	expect(answers.map((res) => res.status())).toEqual(answers.map(() => 401));
	await request.dispose();
});
