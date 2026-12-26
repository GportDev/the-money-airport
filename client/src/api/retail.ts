import { api, apiUrl } from "@/api/client";
import type {
	ChargeApplyInput,
	RetailAccount,
	RetailOrderDetail,
	RetailOrderPage,
	TransactionPurchase,
} from "@/types";

export function getRetailAccounts() {
	return api<RetailAccount[]>("/retail/accounts");
}

export function renameRetailAccount(id: string, label: string) {
	return api<RetailAccount>(`/retail/accounts/${id}`, {
		method: "PATCH",
		body: JSON.stringify({ label }),
	});
}

export function disconnectRetailAccount(id: string) {
	return api<{ success: true }>(`/retail/accounts/${id}`, { method: "DELETE" });
}

/** The list keeps `meta`, so it cannot use `api()`, which unwraps `data`. */
export async function getRetailOrders(cursor: string | null) {
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
	const res = await fetch(`${apiUrl}/retail/orders${query}`, { credentials: "include" });
	if (!res.ok) {
		throw new Error("Request failed");
	}
	return (await res.json()) as RetailOrderPage;
}

export function getRetailOrder(id: string) {
	return api<RetailOrderDetail>(`/retail/orders/${id}`);
}

export function setRetailItemCategory(id: string, categoryId: string) {
	return api<{ success: true }>(`/retail/items/${id}`, {
		method: "PATCH",
		body: JSON.stringify({ categoryId }),
	});
}

export function applyCharge(id: string, body: ChargeApplyInput) {
	return api<{ success: true }>(`/retail/charges/${id}/apply`, {
		method: "POST",
		body: JSON.stringify(body),
	});
}

export function undoCharge(id: string) {
	return api<{ success: true }>(`/retail/charges/${id}/undo`, { method: "POST" });
}

export function applyAllCharges() {
	return api<{ applied: number; left: number }>("/retail/apply-all", { method: "POST" });
}

export function getTransactionPurchase(transactionId: string) {
	return api<TransactionPurchase | null>(`/retail/transactions/${transactionId}/purchase`);
}
