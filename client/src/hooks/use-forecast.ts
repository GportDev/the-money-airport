import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	addRowsFromCategories,
	addRowsFromRecurring,
	createForecastRow,
	createOneOff,
	deleteForecastRow,
	deleteOneOff,
	getDebtPlan,
	getDebtSection,
	getForecastMonth,
	getForecastSections,
	getForecastSummary,
	planRemittance,
	reorderDebt,
	setForecastAmounts,
	setRowInstallments,
	updateForecastRow,
	updateOneOff,
} from "@/api/forecast";

const STALE_TIME = 5 * 60 * 1000;

export function useForecastSections(year: number) {
	return useQuery({
		queryKey: ["forecast", "sections", year],
		queryFn: () => getForecastSections(year),
		staleTime: STALE_TIME,
	});
}

export function useForecastSummary(year: number) {
	return useQuery({
		queryKey: ["forecast", "summary", year],
		queryFn: () => getForecastSummary(year),
		staleTime: STALE_TIME,
	});
}

/** `currency` picks one Operating cash ledger; null is the first one (Base first). */
export function useForecastMonth(year: number, month: number, currency: string | null) {
	return useQuery({
		queryKey: ["forecast", "month", year, month, currency],
		queryFn: () => getForecastMonth(year, month, currency),
		staleTime: STALE_TIME,
	});
}

/** Any plan edit moves the projection, so every Forecast view refetches. */
function useForecastMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: fn,
		onSuccess: () => client.invalidateQueries({ queryKey: ["forecast"] }),
	});
}

export function useCreateForecastRow() {
	return useForecastMutation(createForecastRow);
}

export function useUpdateForecastRow() {
	return useForecastMutation(updateForecastRow);
}

export function useSetForecastAmounts() {
	return useForecastMutation(setForecastAmounts);
}

export function useDeleteForecastRow() {
	return useForecastMutation(deleteForecastRow);
}

export function useAddRowsFromCategories() {
	return useForecastMutation(addRowsFromCategories);
}

export function useAddRowsFromRecurring() {
	return useForecastMutation(addRowsFromRecurring);
}

export function useCreateOneOff() {
	return useForecastMutation(createOneOff);
}

export function useUpdateOneOff() {
	return useForecastMutation(updateOneOff);
}

export function useDeleteOneOff() {
	return useForecastMutation(deleteOneOff);
}

export function useDebtPlan() {
	return useQuery({
		queryKey: ["forecast", "debt"],
		queryFn: getDebtPlan,
		staleTime: STALE_TIME,
	});
}

export function useDebtSection(year: number) {
	return useQuery({
		queryKey: ["forecast", "debt-section", year],
		queryFn: () => getDebtSection(year),
		staleTime: STALE_TIME,
	});
}

/** A custom order also changes Goals' payoff months. */
export function useReorderDebt() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: reorderDebt,
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: ["forecast"] });
			void client.invalidateQueries({ queryKey: ["settings"] });
			void client.invalidateQueries({ queryKey: ["goals"] });
		},
	});
}

export function useSetRowInstallments() {
	return useForecastMutation(setRowInstallments);
}

export function usePlanRemittance() {
	return useForecastMutation(planRemittance);
}
