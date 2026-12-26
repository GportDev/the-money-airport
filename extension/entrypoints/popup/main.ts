import type { ConnectedAccount } from "../../lib/messages";
import { storeHosts } from "../../lib/stores/hosts";
import type { SyncResult } from "../../lib/sync";
import { appLink, element, problemText, send } from "../../lib/ui";

const list = document.querySelector("#accounts") as HTMLUListElement;
const status = document.querySelector("#status") as HTMLParagraphElement;

document.querySelector("#open")?.append(appLink("Open Money Airport"));
document.querySelector("#connect")?.addEventListener("click", async () => {
	await send({ type: "open-connect" });
	window.close();
});
void showAccounts();

async function showAccounts() {
	const accounts = await send<ConnectedAccount[]>({ type: "accounts" });
	list.replaceChildren(...accounts.map(accountRow));
	if (accounts.length === 0) {
		status.textContent = "No store connected in this browser yet.";
	}
}

function accountRow(account: ConnectedAccount) {
	const store = storeHosts(account.store).name;
	const sync = element("button", { type: "button", textContent: "Sync now" });
	sync.addEventListener("click", () => syncNow(account, sync));
	const details = element("div", {}, [element("strong", { textContent: account.label })]);
	if (account.problem) {
		details.append(element("small", { textContent: problemText(account.problem, store) }));
	}
	return element("li", {}, [details, sync]);
}

async function syncNow(account: ConnectedAccount, button: HTMLButtonElement) {
	button.disabled = true;
	status.textContent = `Reading ${account.label}…`;
	const result = await send<SyncResult>({ type: "sync", accountId: account.id, isOlder: false });
	await showAccounts();
	status.textContent = result.problem
		? problemText(result.problem, storeHosts(account.store).name)
		: `${result.orders} orders read`;
}
