import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	applyAllCharges,
	applyCharge,
	disconnectRetailAccount,
	getRetailAccounts,
	getRetailOrder,
	getRetailOrders,
	getTransactionPurchase,
	renameRetailAccount,
	setRetailItemCategory,
	undoCharge,
} from "@/api/retail";
import { invalidateLedger } from "@/lib/invalidate";
import type { ChargeApplyInput } from "@/types";

const SYNCING_REFETCH_MS = 5000;

export function useRetailAccounts() {
	return useQuery({
		queryKey: ["retail", "accounts"],
		queryFn: getRetailAccounts,
		staleTime: 30 * 60 * 1000,
		refetchInterval: ({ state }) =>
			state.data?.some((account) => account.syncState === "syncing") ? SYNCING_REFETCH_MS : false,
	});
}

export function useRetailOrders() {
	return useInfiniteQuery({
		queryKey: ["retail", "orders"],
		queryFn: ({ pageParam }) => getRetailOrders(pageParam),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.meta.nextCursor,
		staleTime: 5 * 60 * 1000,
	});
}

export function useRetailOrder(id: string) {
	return useQuery({
		queryKey: ["retail", "order", id],
		queryFn: () => getRetailOrder(id),
		staleTime: 5 * 60 * 1000,
	});
}

export function useTransactionPurchase(transactionId: string) {
	return useQuery({
		queryKey: ["retail", "purchase", transactionId],
		queryFn: () => getTransactionPurchase(transactionId),
		staleTime: 5 * 60 * 1000,
	});
}

/** Retail changes can split or relink Transactions, so every rollup refetches. */
function useRetailMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
	const client = useQueryClient();
	return useMutation({ mutationFn: fn, onSuccess: () => invalidateLedger(client) });
}

export function useRenameRetailAccount() {
	return useRetailMutation(({ id, label }: { id: string; label: string }) =>
		renameRetailAccount(id, label),
	);
}

export function useDisconnectRetailAccount() {
	return useRetailMutation((id: string) => disconnectRetailAccount(id));
}

export function useSetRetailItemCategory() {
	return useRetailMutation(({ id, categoryId }: { id: string; categoryId: string }) =>
		setRetailItemCategory(id, categoryId),
	);
}

export function useApplyCharge() {
	return useRetailMutation(({ id, ...body }: { id: string } & ChargeApplyInput) =>
		applyCharge(id, body),
	);
}

export function useUndoCharge() {
	return useRetailMutation((id: string) => undoCharge(id));
}

export function useApplyAllCharges() {
	return useRetailMutation((_: undefined) => applyAllCharges());
}
