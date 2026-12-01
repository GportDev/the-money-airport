import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	copyPreviousBudget,
	deleteBudget,
	getBudgetMonth,
	getPlanLines,
	markLinePaid,
	saveBudget,
	unmarkLinePaid,
} from "@/api/budgets";
import { useHideSlowPlaceholder } from "@/hooks/use-hide-slow-placeholder";
import { invalidatePlan } from "@/lib/invalidate";

export function useBudgetMonth(year: number, month: number) {
	return useHideSlowPlaceholder(
		useQuery({
			queryKey: ["budgets", year, month],
			queryFn: () => getBudgetMonth(year, month),
			staleTime: 5 * 60 * 1000,
			placeholderData: keepPreviousData,
		}),
	);
}

/** Each plan line this month with its status (Paid, Late, Upcoming, spending). */
export function useBudgetLines(year: number, month: number) {
	return useQuery({
		queryKey: ["budgets", "lines", year, month],
		queryFn: () => getPlanLines(year, month),
		staleTime: 5 * 60 * 1000,
		placeholderData: keepPreviousData,
	});
}

function useBudgetMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: fn,
		onSuccess: () => invalidatePlan(client),
	});
}

export function useSaveBudget() {
	return useBudgetMutation(saveBudget);
}

export function useDeleteBudget() {
	return useBudgetMutation(deleteBudget);
}

export function useCopyPreviousBudget() {
	return useBudgetMutation(copyPreviousBudget);
}

export function useMarkLinePaid() {
	return useBudgetMutation(markLinePaid);
}

export function useUnmarkLinePaid() {
	return useBudgetMutation(unmarkLinePaid);
}
