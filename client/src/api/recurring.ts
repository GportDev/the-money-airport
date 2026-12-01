import { api } from "@/api/client";
import type { Cadence, RecurringCandidate, RecurringListItem, RecurringMonth } from "@/types";

export type CreateRecurringInput = {
	merchantName: string;
	amount: number;
	cadence: Cadence;
	nextDate: string;
	bankAccountId?: string | null;
	categoryId?: string | null;
	isActive?: boolean;
	isManual?: boolean;
};

export function getRecurring() {
	return api<RecurringMonth>("/recurring");
}

export function detectRecurring() {
	return api<RecurringCandidate[]>("/recurring/detect", { method: "POST" });
}

export function createRecurring(body: CreateRecurringInput) {
	return api<RecurringListItem>("/recurring", { method: "POST", body: JSON.stringify(body) });
}
