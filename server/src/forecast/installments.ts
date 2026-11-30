import type { forecastRow } from "../db/schema/forecast";

/** A plan row paid in a fixed number of monthly installments ("Car 32/33"). */
export type Installments = { count: number; firstMonth: string };

export type InstallmentsDto = Installments & { lastMonth: string };

/** `YYYY-MM` → months since year 0, so months compare and subtract as numbers. */
export function monthIndex(month: string) {
	return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
}

export function monthFromIndex(index: number) {
	return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function lastInstallmentMonth(installments: Installments) {
	return monthFromIndex(monthIndex(installments.firstMonth) + installments.count - 1);
}

/** 1-based installment number for `month`, or null outside the plan's months. */
export function installmentNumber(installments: Installments, month: string) {
	const number = monthIndex(month) - monthIndex(installments.firstMonth) + 1;
	return number >= 1 && number <= installments.count ? number : null;
}

export function installmentsOf(row: typeof forecastRow.$inferSelect): InstallmentsDto | null {
	if (row.installmentCount === null || row.firstInstallmentMonth === null) return null;
	const installments = { count: row.installmentCount, firstMonth: row.firstInstallmentMonth };
	return { ...installments, lastMonth: lastInstallmentMonth(installments) };
}
