import { api } from "@/api/client";
import type { InstallmentPlan, InstallmentPlanInput } from "@/types";

export function setInstallmentPlan({
	transactionId,
	...body
}: InstallmentPlanInput & { transactionId: string }) {
	return api<InstallmentPlan>(`/transactions/${transactionId}/installments`, {
		method: "PUT",
		body: JSON.stringify(body),
	});
}

export function removeInstallmentPlan(transactionId: string) {
	return api<{ success: boolean }>(`/transactions/${transactionId}/installments`, {
		method: "DELETE",
	});
}

export function getCardInstallments(bankAccountId: string) {
	return api<InstallmentPlan[]>(`/accounts/${bankAccountId}/installments`);
}
