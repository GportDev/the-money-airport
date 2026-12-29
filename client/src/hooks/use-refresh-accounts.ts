import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { syncAll } from "@/api/plaid";
import { syncAllPluggy } from "@/api/pluggy";
import { invalidateLedger } from "@/lib/invalidate";

/** Refreshes Plaid and Pluggy side by side, so one provider that fails does not stop the other. */
export function useRefreshAccounts() {
	const client = useQueryClient();
	async function refresh() {
		const results = await Promise.allSettled([syncAll(), syncAllPluggy()]);
		await invalidateLedger(client);
		const failed = results.find((result) => result.status === "rejected");
		if (failed) throw failed.reason;
	}
	return () => {
		toast.promise(refresh(), {
			loading: "Refreshing accounts…",
			success: "Accounts refreshed",
			error: "Could not refresh accounts",
		});
	};
}
