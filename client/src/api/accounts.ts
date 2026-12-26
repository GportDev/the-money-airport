import { api } from "@/api/client";
import type { BankAccount, NetWorth, PaymentRule } from "@/types";

export function getAccounts() {
	return api<BankAccount[]>("/accounts");
}

export function getNetWorth(range = "1m") {
	return api<NetWorth>(`/accounts/net-worth?range=${range}`);
}

export function createAccount(body: {
	name: string;
	type: string;
	displayGroup: BankAccount["displayGroup"];
	currentBalance: number;
	isoCurrencyCode?: string;
	creditLimit?: number | null;
}) {
	return api<BankAccount>("/accounts", { method: "POST", body: JSON.stringify(body) });
}

export function updateAccount(
	id: string,
	body: {
		name?: string;
		currentBalance?: number;
		creditLimit?: number | null;
		isHidden?: boolean;
		apyBps?: number | null;
		inCashPlan?: boolean;
		inDebtPlan?: boolean;
		aprBps?: number | null;
		statementCloseDay?: number | null;
		paymentDueDay?: number | null;
		payAheadDays?: number;
		paymentRule?: PaymentRule;
		fixedPayment?: number | null;
		usualPersonId?: string | null;
	},
) {
	return api<BankAccount>(`/accounts/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

/** Marks the BankAccount's Shared Transactions to its usual person. */
export function markPastTransactions(id: string) {
	return api<{ updated: number }>(`/accounts/${id}/mark-past`, { method: "POST" });
}

export function deleteAccount(id: string) {
	return api<{ success: true }>(`/accounts/${id}`, { method: "DELETE" });
}
