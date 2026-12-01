import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createRecurring, detectRecurring, getRecurring } from "@/api/recurring";
import { invalidatePlan } from "@/lib/invalidate";

const STALE_TIME = 5 * 60 * 1000;

export function useRecurring() {
	return useQuery({
		queryKey: ["recurring", "month"],
		queryFn: getRecurring,
		staleTime: STALE_TIME,
	});
}

/** Read-only, though the route is a POST: it suggests patterns and stores nothing. */
export function useRecurringCandidates() {
	return useQuery({
		queryKey: ["recurring", "detect"],
		queryFn: detectRecurring,
		staleTime: STALE_TIME,
	});
}

/** Recurring bills are plan lines, so Budget, Forecasting, and the Dashboard all change. */
function useRecurringMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: fn,
		onSuccess: () => invalidatePlan(client),
	});
}

export function useCreateRecurring() {
	return useRecurringMutation(createRecurring);
}
