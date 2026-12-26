import path from "node:path";
import { type BrowserContext, test as base, chromium, expect, type Page } from "@playwright/test";
import { signUp } from "./auth";
import { dataOf, RETAIL } from "./retail";

const EXTENSION_DIR = path.resolve("extension/.output/chrome-mv3-e2e");
const SYNC_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 60_000;

export type SyncedAccount = {
	id: string;
	label: string;
	syncState: string;
	syncError: string | null;
};

export { expect } from "@playwright/test";

/** Chrome with the extension loaded; `page` is signed in to Money Airport. */
export const test = base.extend<{ context: BrowserContext; extensionId: string }>({
	// biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures it needs from here.
	context: async ({}, use) => {
		const context = await chromium.launchPersistentContext("", {
			channel: "chromium",
			baseURL: "http://localhost:5173",
			args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`],
		});
		await use(context);
		await context.close();
	},
	extensionId: async ({ context }, use) => {
		const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
		await use(new URL(worker.url()).host);
	},
	page: async ({ context }, use) => {
		const page = await context.newPage();
		await signUp(page);
		await use(page);
	},
});

/** A sync opens several pages, each with its own wait. */
test.beforeEach(() => test.setTimeout(TEST_TIMEOUT_MS));

/** Fills in the extension's connect page. The caller checks how it ends. */
export async function submitConnect(
	context: BrowserContext,
	extensionId: string,
	store: string,
	label: string,
) {
	const page = await context.newPage();
	await page.goto(`chrome-extension://${extensionId}/connect.html`);
	await page.getByRole("combobox", { name: /^Store/ }).selectOption({ label: store });
	await page.getByLabel("Account name").fill(label);
	await page.getByRole("button", { name: "Connect" }).click();
	return page;
}

export async function accountsOf(page: Page) {
	return dataOf<SyncedAccount[]>(await page.request.get(`${RETAIL}/accounts`));
}

/** Waits until the last sync of an account ends in `state`. */
export async function expectSyncState(page: Page, label: string, state: string) {
	await expect
		.poll(
			async () => (await accountsOf(page)).find((account) => account.label === label)?.syncState,
			{ timeout: SYNC_TIMEOUT_MS },
		)
		.toBe(state);
}

export async function connectAndSync(
	page: Page,
	extensionId: string,
	store: string,
	label: string,
) {
	const connect = await submitConnect(page.context(), extensionId, store, label);
	await expect(connect.getByRole("status")).toContainText("Connected");
	await connect.close();
	await expectSyncState(page, label, "synced");
}

/** Clicks Sync now in the Retail Sync tab and waits for its toast. */
export async function syncNow(page: Page, result: string | RegExp) {
	await page.goto("/transactions?tab=retail");
	await page.getByRole("button", { name: "Sync now" }).click();
	await expect(page.locator("[data-sonner-toast]").getByText(result)).toBeVisible({
		timeout: SYNC_TIMEOUT_MS,
	});
}
