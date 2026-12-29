import { api } from "@/api/client";
import type { BankRenewal, FoundBankAccounts, PluggyCredentials, PluggyStatus } from "@/types";

export type FindBankInput = {
	itemId: string;
	bankName: string;
	credentials?: PluggyCredentials;
};

export type ConnectBankInput = FindBankInput & { accountIds: string[] };

export function getPluggyStatus() {
	return api<PluggyStatus>("/pluggy");
}

export function findBankAccounts(input: FindBankInput) {
	return api<FoundBankAccounts>("/pluggy/find", { method: "POST", body: JSON.stringify(input) });
}

export function connectBank(input: ConnectBankInput) {
	return api<{ id: string; bankName: string; accounts: number }>("/pluggy/connections", {
		method: "POST",
		body: JSON.stringify(input),
	});
}

export function replacePluggyCredentials(credentials: PluggyCredentials) {
	return api<{ success: true }>("/pluggy/credentials", {
		method: "PUT",
		body: JSON.stringify(credentials),
	});
}

export function syncAllPluggy() {
	return api<{ connections: number }>("/pluggy/sync-all", { method: "POST" });
}

/** Asks Pluggy for news when the last check is old; answers how many banks it checked. */
export function checkPluggy() {
	return api<{ checked: number }>("/pluggy/check", { method: "POST" });
}

export type RenewBankInput = {
	connectionId: string;
	itemId: string;
	/** The new account each of the User's accounts is, or null when it is none of them. */
	choices?: Record<string, string | null>;
};

export function renewBank({ connectionId, ...input }: RenewBankInput) {
	return api<BankRenewal>(`/pluggy/connections/${connectionId}/renew`, {
		method: "POST",
		body: JSON.stringify(input),
	});
}

export function disconnectBank(connectionId: string) {
	return api<{ success: true }>(`/pluggy/connections/${connectionId}`, { method: "DELETE" });
}

export function reconnectBank(connectionId: string) {
	return api<{ success: true }>(`/pluggy/connections/${connectionId}/reconnect`, {
		method: "POST",
	});
}
