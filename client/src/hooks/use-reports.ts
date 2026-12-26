import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
	getBalanceHistory,
	getCashFlowTrend,
	getIncomeVsExpenses,
	getSpendingByCategory,
	getTopCategories,
} from "@/api/reports";
import { useHideSlowPlaceholder } from "@/hooks/use-hide-slow-placeholder";
import type { ReportRange, ReportScope } from "@/types";

const REPORT_STALE_TIME = 5 * 60 * 1000;

function useReport<T>(
	name: string,
	scope: ReportScope,
	fetcher: (scope: ReportScope) => Promise<T>,
) {
	return useHideSlowPlaceholder(
		useQuery({
			queryKey: ["reports", name, scope.dateFrom, scope.dateTo, scope.person],
			queryFn: () => fetcher(scope),
			staleTime: REPORT_STALE_TIME,
			placeholderData: keepPreviousData,
		}),
	);
}

export function useSpendingByCategory(scope: ReportScope) {
	return useReport("spending-by-category", scope, getSpendingByCategory);
}

export function useTopCategories(scope: ReportScope) {
	return useReport("top-categories", scope, (value) => getTopCategories(value));
}

export function useIncomeVsExpenses(scope: ReportScope) {
	return useReport("income-vs-expenses", scope, getIncomeVsExpenses);
}

export function useCashFlowTrend(scope: ReportScope) {
	return useReport("cash-flow-trend", scope, getCashFlowTrend);
}

export function useBalanceHistory(range: ReportRange) {
	return useReport("balance-history", range, getBalanceHistory);
}
