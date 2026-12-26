import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
	type ExtensionSyncResult,
	getExtensionAccounts,
	openExtensionConnect,
	syncWithExtension,
} from "@/api/retail-extension";
import { invalidateLedger } from "@/lib/invalidate";
import type { RetailAccount } from "@/types";

export type SyncTotals = Pick<ExtensionSyncResult, "orders" | "applied" | "review">;

/** `data` is null when this browser does not have the extension. */
export function useRetailExtension() {
	return useQuery({
		queryKey: ["retail", "extension"],
		queryFn: getExtensionAccounts,
		staleTime: 0,
		refetchOnWindowFocus: true,
	});
}

export function useOpenExtensionConnect() {
	return useMutation({ mutationFn: openExtensionConnect });
}

/** Syncs one account after another. One that stops does not keep the others from running. */
async function syncAll({ accountIds, isOlder }: { accountIds: string[]; isOlder: boolean }) {
	const totals: SyncTotals = { orders: 0, applied: 0, review: 0 };
	let problem: string | null = null;
	for (const accountId of accountIds) {
		const result = await syncWithExtension(accountId, isOlder);
		totals.orders += result.orders;
		totals.applied += result.applied;
		totals.review += result.review;
		problem ??= result.problem === "app_signed_out" ? "Sign in to Money Airport" : result.message;
	}
	if (problem) throw new Error(problem);
	return totals;
}

export function useSyncStores() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: syncAll,
		// A sync that stopped halfway still saved the orders it had read.
		onSettled: () => invalidateLedger(client),
	});
}

/** A sync also runs without this page, once a day. Its orders show up as soon as it ends. */
export function useRefreshAfterSync(accounts: RetailAccount[] | undefined) {
	const client = useQueryClient();
	const isSyncing = accounts?.some((account) => account.syncState === "syncing") ?? false;
	const wasSyncing = useRef(isSyncing);
	useEffect(() => {
		if (wasSyncing.current && !isSyncing) void invalidateLedger(client);
		wasSyncing.current = isSyncing;
	}, [client, isSyncing]);
}
