import { toast } from "sonner";
import { type SyncTotals, useSyncStores } from "@/hooks/use-retail-extension";
import { countOf } from "@/lib/retail";

/** Runs a sync behind one toast that goes from progress to the result or the error. */
export function useStoreSync() {
	const stores = useSyncStores();

	function sync(accountIds: string[], isOlder = false) {
		toast.promise(stores.mutateAsync({ accountIds, isOlder }), {
			loading: isOlder ? "Reading one more year of orders…" : "Reading your orders…",
			success: resultText,
			error: (error: Error) => error.message,
		});
	}

	return { sync, isSyncing: stores.isPending };
}

function resultText({ orders, applied, review }: SyncTotals) {
	return `${countOf(orders, "order")} read, ${applied} applied, ${review} to review`;
}
