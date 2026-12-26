import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { accountsStore, type LocalAccount } from "../lib/accounts-store";
import { AccountGone } from "../lib/api";
import type { BackgroundMessage, ConnectResult } from "../lib/messages";
import { connectAccount, syncAccount } from "../lib/sync";
import { SyncStop } from "../lib/sync-stop";

const ALARM = "daily-sync";
const CHECK_EVERY_MINUTES = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export default defineBackground(() => {
	browser.runtime.onInstalled.addListener(scheduleChecks);
	browser.runtime.onStartup.addListener(scheduleChecks);
	browser.alarms.onAlarm.addListener((alarm) => {
		if (alarm.name === ALARM) {
			void syncDueAccounts();
		}
	});
	browser.runtime.onMessage.addListener((message: BackgroundMessage, _sender, respond) => {
		void answer(message).then(respond);
		// Keeps the channel open until `respond` runs.
		return true;
	});
});

/** Checks soon after Chrome opens, so a sync missed while it was closed runs then. */
async function scheduleChecks() {
	await browser.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: CHECK_EVERY_MINUTES });
}

async function syncDueAccounts() {
	for (const account of await accountsStore.list()) {
		if (isDue(account)) {
			await syncAccount(account.id, { isOlder: false });
		}
	}
}

/** A store that asked for a sign-in or a check waits for the User to click Sync now. */
function isDue({ problem, lastTriedAt }: LocalAccount) {
	const needsUser =
		problem === "signed_out" || problem === "blocked" || problem === "other_account";
	return !needsUser && (lastTriedAt === null || Date.now() - lastTriedAt >= DAY_MS);
}

async function answer(message: BackgroundMessage) {
	switch (message.type) {
		case "accounts":
			return (await accountsStore.list()).map(({ id, store, label, problem }) => ({
				id,
				store,
				label,
				problem,
			}));
		case "open-connect":
			await browser.tabs.create({ url: browser.runtime.getURL("/connect.html") });
			return null;
		case "connect":
			return connect(message);
		case "sync":
			return syncAccount(message.accountId, { isOlder: message.isOlder });
	}
}

async function connect(
	input: Extract<BackgroundMessage, { type: "connect" }>,
): Promise<ConnectResult> {
	try {
		const accountId = await connectAccount(input);
		void syncAccount(accountId, { isOlder: false });
		return { ok: true, accountId };
	} catch (error) {
		if (error instanceof SyncStop || error instanceof AccountGone) {
			const problem = error instanceof SyncStop ? error.problem : "failed";
			return { ok: false, problem, message: error.message };
		}
		return { ok: false, problem: "failed", message: "The store could not be connected" };
	}
}
