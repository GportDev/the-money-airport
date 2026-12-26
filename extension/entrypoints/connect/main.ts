import { browser } from "wxt/browser";
import { api } from "../../lib/api";
import { IS_FIXTURE_BUILD } from "../../lib/config";
import type { ConnectedAccount, ConnectResult } from "../../lib/messages";
import { STORES, storeHosts } from "../../lib/stores/hosts";
import type { RetailAccount, StoreId } from "../../lib/types";
import { appLink, element, problemText, send } from "../../lib/ui";

const NEW_ACCOUNT = "";

const form = document.querySelector("#connect") as HTMLFormElement;
const store = document.querySelector("#store") as HTMLSelectElement;
const existingField = document.querySelector("#existing-field") as HTMLLabelElement;
const existing = document.querySelector("#existing") as HTMLSelectElement;
const nameField = document.querySelector("#name-field") as HTMLLabelElement;
const label = document.querySelector("#label") as HTMLInputElement;
const coverage = document.querySelector("#coverage") as HTMLParagraphElement;
const status = document.querySelector("#status") as HTMLParagraphElement;
const submit = form.querySelector("button") as HTMLButtonElement;

let reconnectable: RetailAccount[] = [];

store.append(...STORES.map(({ id, name }) => element("option", { value: id, textContent: name })));
store.addEventListener("change", showStore);
existing.addEventListener("change", showNameField);
form.addEventListener("submit", (event) => {
	event.preventDefault();
	void connect();
});
showStore();
void loadReconnectable();

/** Accounts Money Airport has and this Chrome does not, for example after a reinstall. */
async function loadReconnectable() {
	try {
		const [accounts, connected] = await Promise.all([
			api.accounts(),
			send<ConnectedAccount[]>({ type: "accounts" }),
		]);
		const ids = new Set(connected.map((account) => account.id));
		reconnectable = accounts.filter((account) => !ids.has(account.id));
		showStore();
	} catch {
		status.replaceChildren("Sign in to Money Airport in this browser first. ", appLink("Open it"));
	}
}

function showStore() {
	const id = store.value as StoreId;
	const choices = reconnectable.filter((account) => account.store === id);
	coverage.textContent = storeHosts(id).coverage;
	existing.replaceChildren(
		element("option", { value: NEW_ACCOUNT, textContent: "New account" }),
		...choices.map((account) =>
			element("option", { value: account.id, textContent: `Reconnect ${account.label}` }),
		),
	);
	existingField.hidden = choices.length === 0;
	label.value = `My ${storeHosts(id).name}`;
	showNameField();
}

function showNameField() {
	const isNew = existing.value === NEW_ACCOUNT;
	nameField.hidden = !isNew;
	label.required = isNew;
}

async function connect() {
	const id = store.value as StoreId;
	const { name, hosts } = storeHosts(id);
	// Chrome shows its question only right after a click, so nothing may be awaited before this.
	const isAllowed = IS_FIXTURE_BUILD || (await browser.permissions.request({ origins: hosts }));
	if (!isAllowed) {
		status.textContent = `Retail Sync needs access to ${name} to read your orders.`;
		return;
	}
	submit.disabled = true;
	status.textContent = `Checking your ${name} account…`;
	const result = await send<ConnectResult>({
		type: "connect",
		store: id,
		label: label.value.trim(),
		reconnectId: existing.value || undefined,
	});
	submit.disabled = false;
	if (result.ok) {
		status.replaceChildren("Connected. The first sync is running. ", appLink("See your orders"));
		return;
	}
	status.textContent =
		result.problem === "failed" ? result.message : problemText(result.problem, name);
}
