import { api } from "@/api/client";
import type { FoundBankAccounts, PluggyCredentials, PluggyStatus } from "@/types";

export type FindBankInput = { itemId: string; credentials?: PluggyCredentials };

export type ConnectBankInput = FindBankInput & { bankName: string; accountIds: string[] };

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

export function disconnectBank(connectionId: string) {
	return api<{ success: true }>(`/pluggy/connections/${connectionId}`, { method: "DELETE" });
}

export function reconnectBank(connectionId: string) {
	return api<{ success: true }>(`/pluggy/connections/${connectionId}/reconnect`, {
		method: "POST",
	});
}
