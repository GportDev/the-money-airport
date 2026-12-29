import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	connectBank,
	findBankAccounts,
	getPluggyStatus,
	renewBank,
	replacePluggyCredentials,
} from "@/api/pluggy";
import { invalidateLedger } from "@/lib/invalidate";

const PLUGGY_KEY = ["pluggy"];

export function usePluggyStatus() {
	return useQuery({
		queryKey: PLUGGY_KEY,
		queryFn: getPluggyStatus,
		staleTime: 30 * 60 * 1000,
	});
}

export function useFindBankAccounts() {
	return useMutation({ mutationFn: findBankAccounts });
}

export function useConnectBank() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: connectBank,
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: PLUGGY_KEY });
			void invalidateLedger(client);
		},
	});
}

export function useReplacePluggyCredentials() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: replacePluggyCredentials,
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: PLUGGY_KEY });
			void invalidateLedger(client);
		},
	});
}

export function useRenewBank() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: renewBank,
		onSuccess: (result) => {
			if (result.questions.length === 0) void invalidateLedger(client);
		},
	});
}
