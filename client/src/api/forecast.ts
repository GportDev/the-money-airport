import { api } from "@/api/client";
import type {
	DebtPlan,
	ForecastDebtSection,
	ForecastMonth,
	ForecastRow,
	ForecastSection,
	ForecastSummary,
	OneOff,
	OneOffStatus,
} from "@/types";

export type ForecastRowInput = {
	name: string;
	dayOfMonth: number | null;
	bankAccountId: string | null;
	goalId: string | null;
	recurringItemId?: string | null;
};

export type OneOffInput = {
	name: string;
	date: string;
	amount: number;
	bankAccountId: string | null;
	goalId: string | null;
};

export function getForecastSections(year: number) {
	return api<ForecastSection[]>(`/forecast/sections?year=${year}`);
}

export function getForecastSummary(year: number) {
	return api<ForecastSummary>(`/forecast/summary?year=${year}`);
}

export function getForecastMonth(year: number, month: number, currency: string | null) {
	const params = new URLSearchParams({ year: String(year), month: String(month) });
	if (currency) params.set("currency", currency);
	return api<ForecastMonth>(`/forecast/month?${params.toString()}`);
}

export function createForecastRow(body: ForecastRowInput & { sectionId: string }) {
	return api<ForecastRow>("/forecast/rows", { method: "POST", body: JSON.stringify(body) });
}

export function updateForecastRow({ id, ...body }: ForecastRowInput & { id: string }) {
	return api<ForecastRow>(`/forecast/rows/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function setRowInstallments({
	id,
	installments,
}: {
	id: string;
	installments: { count: number; firstMonth: string } | null;
}) {
	return api<ForecastRow>(`/forecast/rows/${id}`, {
		method: "PATCH",
		body: JSON.stringify({ installments }),
	});
}

export function setForecastAmounts({
	id,
	...body
}: {
	id: string;
	year: number;
	amounts: Record<number, number>;
}) {
	return api<ForecastRow>(`/forecast/rows/${id}/amounts`, {
		method: "PUT",
		body: JSON.stringify(body),
	});
}

export function deleteForecastRow(id: string) {
	return api<{ success: true }>(`/forecast/rows/${id}`, { method: "DELETE" });
}

export function addRowsFromCategories(year: number) {
	return api<ForecastRow[]>("/forecast/rows/from-categories", {
		method: "POST",
		body: JSON.stringify({ year }),
	});
}

export function addRowsFromRecurring(year: number) {
	return api<ForecastRow[]>("/forecast/rows/from-recurring", {
		method: "POST",
		body: JSON.stringify({ year }),
	});
}

export function createOneOff(body: OneOffInput & { sectionId: string }) {
	return api<OneOff>("/forecast/one-offs", { method: "POST", body: JSON.stringify(body) });
}

export function updateOneOff({
	id,
	...body
}: Partial<OneOffInput> & { id: string; status?: OneOffStatus }) {
	return api<OneOff>(`/forecast/one-offs/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function deleteOneOff(id: string) {
	return api<{ success: true }>(`/forecast/one-offs/${id}`, { method: "DELETE" });
}

export function getDebtPlan() {
	return api<DebtPlan>("/forecast/debt");
}

export function getDebtSection(year: number) {
	return api<ForecastDebtSection>(`/forecast/debt/section?year=${year}`);
}

export function reorderDebt(bankAccountIds: string[]) {
	return api<DebtPlan>("/forecast/debt/order", {
		method: "PUT",
		body: JSON.stringify({ bankAccountIds }),
	});
}

export function planRemittance(body: {
	currency: string;
	send: number;
	sendDate: string;
	arrivalDate: string;
}) {
	return api<OneOff[]>("/forecast/remittances", { method: "POST", body: JSON.stringify(body) });
}
