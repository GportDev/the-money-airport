import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getCardInstallments, removeInstallmentPlan, setInstallmentPlan } from "@/api/installments";

const STALE_TIME = 5 * 60 * 1000;

export function useCardInstallments(bankAccountId: string) {
	return useQuery({
		queryKey: ["installments", bankAccountId],
		queryFn: () => getCardInstallments(bankAccountId),
		staleTime: STALE_TIME,
	});
}

/** A plan changes what each Statement bills, so the plan, feed, and Forecast refetch. */
function useInstallmentMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: fn,
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: ["installments"] });
			void client.invalidateQueries({ queryKey: ["transactions"] });
			void client.invalidateQueries({ queryKey: ["forecast"] });
		},
	});
}

export function useSetInstallmentPlan() {
	return useInstallmentMutation(setInstallmentPlan);
}

export function useRemoveInstallmentPlan() {
	return useInstallmentMutation(removeInstallmentPlan);
}
