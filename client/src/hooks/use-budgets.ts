import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	copyPreviousBudget,
	getBudgetMonth,
	getPlanLines,
	markLinePaid,
	saveBudget,
	unmarkLinePaid,
} from "@/api/budgets";
import { useHideSlowPlaceholder } from "@/hooks/use-hide-slow-placeholder";
import { invalidatePlan } from "@/lib/invalidate";

/** The household's month; with a person, their own actuals come next to the household's. */
export function useBudgetMonth(year: number, month: number, person?: string) {
	return useHideSlowPlaceholder(
		useQuery({
			queryKey: ["budgets", year, month, person],
			queryFn: () => getBudgetMonth(year, month, person),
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

export function useCopyPreviousBudget() {
	return useBudgetMutation(copyPreviousBudget);
}

export function useMarkLinePaid() {
	return useBudgetMutation(markLinePaid);
}

export function useUnmarkLinePaid() {
	return useBudgetMutation(unmarkLinePaid);
}
