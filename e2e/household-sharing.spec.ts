import { type ChildProcess, spawn } from "node:child_process";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
	addTransaction,
	connectFakeBank,
	createAccount,
	dataOf,
	editTransaction,
	getTransaction,
	listTransactions,
} from "./helpers/books";
import { databaseName, runSql } from "./helpers/db";
import {
	acceptInvite,
	addMember,
	addPerson,
	getHousehold,
	invitePerson,
	newLogin,
	ownPerson,
	uniqueEmail,
} from "./helpers/household";

const API = "http://localhost:3000/api";
const GONE = "This invite no longer works. Ask for a new one.";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

type AccountRow = { id: string; name: string; source: string; plaidItemId: string | null };

async function accounts(page: Page) {
	return dataOf<AccountRow[]>(await page.request.get(`${API}/accounts`));
}

async function settings(page: Page) {
	return dataOf<{
		currency: string;
		dashboardWidgets: { id: string; visible: boolean; order: number }[];
	}>(await page.request.get(`${API}/settings`));
}

async function openHousehold(page: Page) {
	await page.goto("/settings");
	const section = page.getByRole("region", { name: "Household" });
	await expect(section.getByRole("list", { name: "People" })).toBeVisible();
	return section;
}

function row(section: Locator, name: string) {
	return section.getByRole("listitem", { name, exact: true });
}

async function inviteFromSettings(page: Page, name: string, email: string) {
	const section = await openHousehold(page);
	const person = row(section, name);
	await person.getByRole("button", { name: `Invite ${name}` }).click();
	await person.getByRole("textbox", { name: `${name}'s email` }).fill(email);
	await person.getByRole("button", { name: "Create link" }).click();
	const link = person.getByRole("textbox", { name: "Invite link" });
	await expect(link).toBeVisible();
	return { person, link: await link.inputValue() };
}

function expireInvite(personId: string) {
	runSql(
		`update household_invite set expires_at = now() - interval '1 day' where person_id = '${personId}'`,
	);
}

test("an invited person signs up from the link, joins, and sees the Owner's books", async ({
	page,
	browser,
}) => {
	const accountId = await createAccount(page, { name: "Joint checking", currentBalance: 120_00 });
	await addTransaction(page, { name: "Market", amount: 25_00, bankAccountId: accountId });
	await addPerson(page, "Ana");
	const email = uniqueEmail("ana");
	const { person, link } = await inviteFromSettings(page, "Ana", email);
	await expect(person).toContainText(`Send this to Ana. It works once, for ${email}, until`);

	const context = await browser.newContext({ baseURL: "http://localhost:5173" });
	const ana = await context.newPage();
	await ana.goto(link);
	await expect(ana.getByText("Gabriel invited you")).toBeVisible();
	await expect(ana.getByRole("link", { name: "Log in" })).toBeVisible();
	await ana.getByRole("link", { name: "Sign up" }).click();
	await ana.getByLabel("Name").fill("Ana");
	await ana.getByLabel("Email").fill(email);
	await ana.getByLabel("Password").fill("password1234");
	await ana.getByRole("button", { name: "Sign up" }).click();
	await expect(ana).toHaveURL(/\/invite/);
	await expect(ana.getByText("Your own accounts will be set aside")).toHaveCount(0);
	await ana.getByRole("button", { name: "Join household" }).click();
	await expect(ana).toHaveURL("/");
	await expect(ana.getByText("You joined Gabriel's household")).toBeVisible();
	await expect(ana.getByText(/^Good (morning|afternoon|evening), Ana!$/)).toBeVisible();

	await ana.goto("/transactions");
	await expect(ana.getByText("Market").first()).toBeVisible();
	await ana.goto("/accounts");
	await expect(ana.getByText("Joint checking").first()).toBeVisible();
	const month = new Date().toISOString().slice(0, 7);
	for (const path of ["/accounts/net-worth?range=1m", `/budgets?month=${month}`]) {
		const [mine, theirs] = await Promise.all([
			page.request.get(`${API}${path}`),
			ana.request.get(`${API}${path}`),
		]);
		expect(theirs.status()).toBe(mine.status());
		expect(await theirs.json()).toEqual(await mine.json());
	}
	await context.close();
});

test("a signed-out person logs in from the link and returns to the invite", async ({
	page,
	browser,
}) => {
	const { page: ana, email } = await newLogin(browser, "Ana");
	const person = await addPerson(page, "Ana");
	const { token } = await invitePerson(page, person.id, email);
	await ana.context().clearCookies();
	await ana.goto(`/invite#${token}`);
	await ana.getByRole("link", { name: "Log in" }).click();
	await ana.getByLabel("Email").fill(email);
	await ana.getByLabel("Password").fill("password1234");
	await ana.getByRole("button", { name: "Log in" }).click();
	await expect(ana).toHaveURL(/\/invite/);
	await expect(ana.getByRole("button", { name: "Join household" })).toBeVisible();
	await ana.context().close();
});

test("Google from the invite's sign up returns to the invite, without the token in the URL", async ({
	page,
	browser,
}) => {
	const person = await addPerson(page, "Ana");
	const { token } = await invitePerson(page, person.id, uniqueEmail("ana"));
	const context = await browser.newContext({ baseURL: "http://localhost:5173" });
	const ana = await context.newPage();
	await ana.goto(`/invite#${token}`);
	await ana.getByRole("link", { name: "Sign up" }).click();
	await expect(ana).toHaveURL("/signup?next=%2Finvite");
	const request = ana.waitForRequest("**/api/auth/sign-in/social");
	await ana.route("**/api/auth/sign-in/social", (route) => route.abort());
	await ana.getByRole("button", { name: "Continue with Google" }).click();
	expect((await request).postDataJSON().callbackURL).toBe("http://localhost:5173/invite");
	await context.close();
});

test("Copy link copies the link and says so", async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await addPerson(page, "Ana");
	const { person, link } = await inviteFromSettings(page, "Ana", uniqueEmail("ana"));
	await person.getByRole("button", { name: "Copy link" }).click();
	await expect(page.getByText("Link copied")).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
});

test("a pending invite shows its expiry, and New link replaces the old one", async ({
	page,
	browser,
}) => {
	await addPerson(page, "Ana");
	const { page: ana, email } = await newLogin(browser, "Ana");
	const { link: oldLink } = await inviteFromSettings(page, "Ana", email);
	const person = row(await openHousehold(page), "Ana");
	await expect(person).toContainText("Invite pending, expires");
	await expect(person.getByRole("textbox", { name: "Invite link" })).toHaveCount(0);
	await person.getByRole("button", { name: "New link for Ana" }).click();
	const link = person.getByRole("textbox", { name: "Invite link" });
	await expect(link).toBeVisible();
	expect(await link.inputValue()).not.toBe(oldLink);

	await ana.goto(oldLink);
	await expect(ana.getByText(GONE)).toBeVisible();
	expect((await acceptInvite(ana, new URL(oldLink).hash.slice(1))).status()).toBe(410);
	await ana.context().close();
});

test("Cancel invite ends the link and brings Invite back", async ({ page, browser }) => {
	await addPerson(page, "Ana");
	const { page: ana, email } = await newLogin(browser, "Ana");
	const { person, link } = await inviteFromSettings(page, "Ana", email);
	await person.getByRole("button", { name: "Cancel invite for Ana" }).click();
	await expect(person.getByRole("button", { name: "Invite Ana" })).toBeVisible();
	await expect(person.getByRole("textbox", { name: "Invite link" })).toHaveCount(0);
	await ana.goto(link);
	await expect(ana.getByText(GONE)).toBeVisible();
	expect((await acceptInvite(ana, new URL(link).hash.slice(1))).status()).toBe(410);
	await ana.context().close();
});

test("an expired invite shows as expired and nobody joins", async ({ page, browser }) => {
	const person = await addPerson(page, "Ana");
	const { page: ana, email } = await newLogin(browser, "Ana");
	const { token } = await invitePerson(page, person.id, email);
	expireInvite(person.id);
	await ana.goto(`/invite#${token}`);
	await expect(ana.getByText(GONE)).toBeVisible();
	expect((await acceptInvite(ana, token)).status()).toBe(410);
	await expect(row(await openHousehold(page), "Ana")).toContainText("Invite expired");
	await ana.context().close();
});

test("a used link lets nobody else in, even when two requests race", async ({ page, browser }) => {
	const person = await addPerson(page, "Ana");
	const { page: ana, email } = await newLogin(browser, "Ana");
	const { token } = await invitePerson(page, person.id, email);
	const statuses = (await Promise.all([acceptInvite(ana, token), acceptInvite(ana, token)])).map(
		(res) => res.status(),
	);
	expect(statuses.sort()).toEqual([200, 410]);
	await ana.context().close();
});

test("another email cannot use the invite and is told whose it is", async ({ page, browser }) => {
	const person = await addPerson(page, "Ana");
	const email = uniqueEmail("ana");
	const { token } = await invitePerson(page, person.id, email);
	const { page: bob } = await newLogin(browser, "Bob");
	await bob.goto(`/invite#${token}`);
	await expect(bob.getByText(`This invite is for ${email}`)).toBeVisible();
	await expect(bob.getByRole("button", { name: "Join household" })).toHaveCount(0);
	expect((await acceptInvite(bob, token)).status()).toBe(403);
	await bob.getByRole("button", { name: "Log out" }).click();
	await expect(bob.getByRole("link", { name: "Sign up" })).toBeVisible();
	await bob.context().close();
});

test("the invited email is compared ignoring case", async ({ page, browser }) => {
	const person = await addPerson(page, "Ana");
	const { page: ana, email } = await newLogin(browser, "Ana");
	const { token } = await invitePerson(page, person.id, email.toUpperCase());
	expect((await acceptInvite(ana, token)).status()).toBe(200);
	await ana.context().close();
});

test("an invalid email or the Owner's own email is refused under the field", async ({ page }) => {
	const person = await addPerson(page, "Ana");
	const own = (await ownPerson(page)).email ?? "";
	const section = await openHousehold(page);
	await section.getByRole("button", { name: "Invite Ana" }).click();
	await section.getByRole("textbox", { name: "Ana's email" }).fill(own);
	await section.getByRole("button", { name: "Create link" }).click();
	await expect(section.getByRole("alert")).toHaveText("This is your own email");
	const res = await page.request.post(`${API}/household/people/${person.id}/invite`, {
		data: { email: "nope" },
	});
	expect(res.status()).toBe(400);
});

test("edits by either login show up for the other", async ({ page, browser }) => {
	const { page: ana } = await addMember(page, browser, "Ana");
	const byAna = await addTransaction(ana, { name: "Bakery", amount: 8_00 });
	const byOwner = await addTransaction(page, { name: "Fuel", amount: 40_00 });
	expect((await getTransaction(page, byAna)).name).toBe("Bakery");
	expect((await editTransaction(ana, byOwner, { notes: "Road trip" })).status()).toBe(200);
	await page.goto("/transactions");
	await expect(page.getByText("Bakery").first()).toBeVisible();
	expect((await listTransactions(ana)).map((item) => item.id).sort()).toEqual(
		[byAna, byOwner].sort(),
	);
	await ana.context().close();
});

test("widget layout and greeting are personal, Base currency is shared", async ({
	page,
	browser,
}) => {
	const { page: ana } = await addMember(page, browser, "Ana");
	const { dashboardWidgets } = await settings(ana);
	const hidden = dashboardWidgets.map((widget) =>
		widget.id === "budget" ? { ...widget, visible: false } : widget,
	);
	await dataOf(await ana.request.patch(`${API}/settings`, { data: { dashboardWidgets: hidden } }));
	expect((await settings(ana)).dashboardWidgets.find((w) => w.id === "budget")?.visible).toBe(
		false,
	);
	expect((await settings(page)).dashboardWidgets.find((w) => w.id === "budget")?.visible).toBe(
		true,
	);
	await dataOf(await page.request.patch(`${API}/settings`, { data: { currency: "EUR" } }));
	expect((await settings(ana)).currency).toBe("EUR");
	const dashboard = await dataOf<{ greetingName: string; baseCurrency: string }>(
		await ana.request.get(`${API}/dashboard`),
	);
	expect(dashboard).toMatchObject({ greetingName: "Ana", baseCurrency: "EUR" });
	await ana.context().close();
});

test("a Member sees no Owner-only controls", async ({ page, browser }) => {
	await connectFakeBank(page);
	const { page: ana, email } = await addMember(page, browser, "Ana");
	const section = await openHousehold(ana);
	await expect(row(section, "Gabriel").getByText("Owner", { exact: true })).toBeVisible();
	await expect(row(section, "Ana").getByText("Member", { exact: true })).toBeVisible();
	await expect(row(section, "Ana")).toContainText(email);
	await expect(section.getByRole("button", { name: "Add person" })).toHaveCount(0);
	await expect(section.getByRole("textbox")).toHaveCount(0);
	await expect(section.getByRole("button", { name: /Delete|Invite|Remove access/ })).toHaveCount(0);

	await ana.goto("/accounts");
	const [bank] = (await accounts(ana)).filter((account) => account.source === "plaid");
	await ana.getByRole("button", { name: "Add account" }).click();
	await expect(ana.getByRole("button", { name: "Add manually" })).toBeVisible();
	await expect(ana.getByRole("button", { name: "Connect with Plaid" })).toHaveCount(0);
	await ana.keyboard.press("Escape");
	await ana
		.getByRole("button", { name: new RegExp(bank?.name ?? "") })
		.first()
		.click();
	await expect(ana.getByRole("dialog")).toBeVisible();
	await expect(ana.getByRole("button", { name: "Disconnect" })).toHaveCount(0);
	await ana.context().close();
});

test("every Owner-only endpoint refuses a Member", async ({ page, browser }) => {
	const itemId = await connectFakeBank(page);
	const { page: ana, person } = await addMember(page, browser, "Ana");
	const people = `${API}/household/people`;
	const calls = [
		ana.request.post(`${API}/plaid/create-link-token`),
		ana.request.post(`${API}/plaid/exchange-token`, { data: { publicToken: "x" } }),
		ana.request.delete(`${API}/plaid/items/${itemId}`),
		ana.request.post(`${API}/plaid/items/${itemId}/reconnect`),
		ana.request.post(people, { data: { name: "Leo" } }),
		ana.request.patch(`${people}/${person.id}`, { data: { name: "Leo" } }),
		ana.request.delete(`${people}/${person.id}`),
		ana.request.post(`${people}/${person.id}/invite`, { data: { email: "leo@example.com" } }),
		ana.request.delete(`${people}/${person.id}/invite`),
		ana.request.delete(`${people}/${person.id}/access`),
	];
	for (const res of await Promise.all(calls)) expect(res.status(), res.url()).toBe(403);
	await ana.context().close();
});

test("a Member can refresh banks and manage manual BankAccounts", async ({ page, browser }) => {
	await connectFakeBank(page);
	const { page: ana } = await addMember(page, browser, "Ana");
	expect((await ana.request.post(`${API}/plaid/sync-all`)).status()).toBe(200);
	const id = await createAccount(ana, { name: "Cash box" });
	expect((await accounts(page)).some((account) => account.id === id)).toBe(true);
	expect((await ana.request.delete(`${API}/accounts/${id}`)).ok()).toBe(true);
	expect((await accounts(page)).some((account) => account.id === id)).toBe(false);
	await ana.context().close();
});

test("a joiner's own accounts are set aside, never shown, and back after leaving", async ({
	page,
	browser,
}) => {
	await createAccount(page, { name: "Joint checking" });
	const { page: bob, email } = await newLogin(browser, "Bob");
	const ownId = await createAccount(bob, { name: "Bob's savings", currentBalance: 77_00 });
	const before = await accounts(bob);
	const person = await addPerson(page, "Bob");
	const { token } = await invitePerson(page, person.id, email);
	await bob.goto(`/invite#${token}`);
	await expect(
		bob.getByText(
			"Your own accounts will be set aside while you're in this household. They come back if you leave.",
		),
	).toBeVisible();
	await bob.getByRole("button", { name: "Join household" }).click();
	await expect(bob).toHaveURL("/");
	expect((await accounts(bob)).map((account) => account.name)).toEqual(["Joint checking"]);
	expect((await accounts(page)).some((account) => account.id === ownId)).toBe(false);
	expect(
		(await bob.request.patch(`${API}/accounts/${ownId}`, { data: { name: "X" } })).status(),
	).toBe(404);

	const section = await openHousehold(bob);
	await section.getByRole("button", { name: "Leave household" }).click();
	await bob
		.getByRole("alertdialog", { name: "Leave Gabriel's household?" })
		.getByRole("button", { name: "Leave" })
		.click();
	await expect(bob).toHaveURL("/");
	await expect.poll(async () => (await getHousehold(bob)).role).toBe("owner");
	expect(await accounts(bob)).toEqual(before);
	await bob.goto("/accounts");
	await expect(bob.getByText("Bob's savings").first()).toBeVisible();
	await expect(bob.getByText("Joint checking")).toHaveCount(0);
	await bob.context().close();
});

test("removing access ends it on the next request and keeps the marks", async ({
	page,
	browser,
}) => {
	const { page: ana, person } = await addMember(page, browser, "Ana");
	const marked = await addTransaction(ana, { name: "Yoga", amount: 15_00, personId: person.id });
	const section = await openHousehold(page);
	await expect(section.getByRole("button", { name: "Delete Ana" })).toHaveCount(0);
	expect((await page.request.delete(`${API}/household/people/${person.id}`)).status()).toBe(409);
	await row(section, "Ana").getByRole("button", { name: "Remove access for Ana" }).click();
	await page
		.getByRole("alertdialog", { name: "Remove Ana's access?" })
		.getByRole("button", { name: "Remove access" })
		.click();
	await expect(page.getByText("Ana no longer has access")).toBeVisible();
	await expect(row(section, "Ana").getByRole("button", { name: "Invite Ana" })).toBeVisible();

	expect(await listTransactions(ana)).toEqual([]);
	expect((await ana.request.get(`${API}/transactions/${marked}`)).status()).toBe(404);
	expect((await getTransaction(page, marked)).person?.name).toBe("Ana");
	await ana.context().close();
});

test("a Member cannot join a second household", async ({ page, browser }) => {
	const { page: ana, email } = await addMember(page, browser, "Ana");
	const { page: bob } = await newLogin(browser, "Bob");
	const person = await addPerson(bob, "Ana");
	const { token } = await invitePerson(bob, person.id, email);
	const res = await acceptInvite(ana, token);
	expect(res.status()).toBe(409);
	expect(((await res.json()) as { message: string }).message).toContain("already in a household");
	await ana.goto(`/invite#${token}`);
	await ana.getByRole("button", { name: "Join household" }).click();
	await expect(ana.getByRole("alert")).toContainText("already in a household");
	await ana.context().close();
	await bob.context().close();
});

test("an Owner with Members cannot join, and the Owner cannot leave", async ({ page, browser }) => {
	const { page: ana } = await addMember(page, browser, "Ana");
	const { page: bob } = await newLogin(browser, "Bob");
	const person = await addPerson(bob, "Gabriel");
	const { token } = await invitePerson(bob, person.id, (await ownPerson(page)).email ?? "");
	expect((await acceptInvite(page, token)).status()).toBe(409);
	expect((await page.request.post(`${API}/household/leave`)).status()).toBe(409);
	await ana.context().close();
	await bob.context().close();
});

test("joining a household ends the joiner's own open invites", async ({ page, browser }) => {
	const { page: bob, email } = await newLogin(browser, "Bob");
	const { page: ana, email: anaEmail } = await newLogin(browser, "Ana");
	const inBobs = await addPerson(bob, "Ana");
	const { token: bobsToken } = await invitePerson(bob, inBobs.id, anaEmail);
	const person = await addPerson(page, "Bob");
	const { token } = await invitePerson(page, person.id, email);
	expect((await acceptInvite(bob, token)).status()).toBe(200);
	expect((await acceptInvite(ana, bobsToken)).status()).toBe(410);
	await bob.context().close();
	await ana.context().close();
});

test("another User gets 404 for the household's data and invites", async ({ page, browser }) => {
	const transactionId = await addTransaction(page, { name: "Market", amount: 5_00 });
	const person = await addPerson(page, "Ana");
	await invitePerson(page, person.id, uniqueEmail("ana"));
	const { page: cat } = await newLogin(browser, "Cat");
	const url = `${API}/household/people/${person.id}`;
	expect((await cat.request.get(`${API}/transactions/${transactionId}`)).status()).toBe(404);
	const invite = await cat.request.post(`${url}/invite`, { data: { email: "cat@example.com" } });
	expect(invite.status()).toBe(404);
	expect((await cat.request.delete(`${url}/invite`)).status()).toBe(404);
	expect((await cat.request.delete(`${url}/access`)).status()).toBe(404);
	expect((await cat.request.delete(`${API}/household/people/${UNKNOWN_ID}/access`)).status()).toBe(
		404,
	);
	expect((await getHousehold(page)).people[1]?.invite).not.toBeNull();
	await cat.context().close();
});

test.describe("with ALLOWED_EMAILS set", () => {
	const PORT = 3955;
	const LIMITED_API = `http://localhost:${PORT}/api`;
	let server: ChildProcess;

	test.beforeAll(async () => {
		server = spawn("node", ["dist/main.js"], {
			cwd: join(__dirname, "../server"),
			env: {
				...process.env,
				BETTER_AUTH_SECRET: "playwright-better-auth-secret-32ch",
				BETTER_AUTH_URL: `http://localhost:${PORT}`,
				CLIENT_URL: "http://localhost:5173",
				DATABASE_URL: `postgresql://money:money@localhost:5433/${databaseName()}`,
				DISABLE_EMAIL_SIGNUP: "false",
				ENCRYPTION_KEY: "0".repeat(64),
				ALLOWED_EMAILS: "someone@example.com",
				PLAID_FAKE: "1",
				PORT: String(PORT),
			},
		});
		await expect
			.poll(
				() =>
					fetch(`${LIMITED_API}/health`).then(
						(res) => res.status,
						() => 0,
					),
				{
					timeout: 20_000,
				},
			)
			.toBe(200);
	});

	test.afterAll(() => {
		server.kill();
	});

	test("only an email with an open invite may sign up besides the listed ones", async ({
		page,
	}) => {
		const signUpAs = (email: string) =>
			fetch(`${LIMITED_API}/auth/sign-up/email`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" },
				body: JSON.stringify({ name: "Ana", email, password: "password1234" }),
			});
		const person = await addPerson(page, "Ana");
		const email = uniqueEmail("ana");
		expect((await signUpAs(email)).status).toBe(403);
		await invitePerson(page, person.id, email);
		expect((await signUpAs(email)).status).toBe(200);
	});
});
