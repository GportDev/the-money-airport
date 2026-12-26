import { api } from "@/api/client";
import type {
	BalanceHistoryReport,
	CashFlowTrendReport,
	IncomeVsExpensesReport,
	ReportRange,
	ReportScope,
	SpendingByCategoryReport,
	SpendingReport,
} from "@/types";

function rangeQuery(range: ReportRange) {
	return new URLSearchParams({ dateFrom: range.dateFrom, dateTo: range.dateTo }).toString();
}

function scopeQuery({ person, ...range }: ReportScope) {
	const query = rangeQuery(range);
	return person ? `${query}&person=${person}` : query;
}

export function getSpendingByCategory(scope: ReportScope) {
	return api<SpendingByCategoryReport>(`/reports/spending-by-category?${scopeQuery(scope)}`);
}

export function getTopCategories(scope: ReportScope, limit = 5) {
	return api<SpendingReport>(`/reports/top-categories?${scopeQuery(scope)}&limit=${limit}`);
}

export function getIncomeVsExpenses(scope: ReportScope) {
	return api<IncomeVsExpensesReport>(`/reports/income-vs-expenses?${scopeQuery(scope)}`);
}

export function getCashFlowTrend(scope: ReportScope) {
	return api<CashFlowTrendReport>(`/reports/cash-flow-trend?${scopeQuery(scope)}`);
}

export function getBalanceHistory(range: ReportRange) {
	return api<BalanceHistoryReport>(`/reports/balance-history?${rangeQuery(range)}`);
}
