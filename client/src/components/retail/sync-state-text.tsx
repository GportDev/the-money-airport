import { formatSyncedAt } from "@/lib/format";
import { STORES } from "@/lib/retail";
import type { RetailAccount } from "@/types";

type Props = { account: RetailAccount };

/** Where the last sync of a store account stands, and what the User has to do about it. */
export function SyncStateText({ account }: Props) {
	const store = STORES[account.store];
	switch (account.syncState) {
		case "never":
			return <span className="text-muted-foreground">Not synced yet</span>;
		case "syncing":
			return (
				<span className="text-muted-foreground">
					{account.lastSyncedAt ? "Syncing" : "First sync running"}
				</span>
			);
		case "synced":
			return (
				<span className="text-muted-foreground">Synced {formatSyncedAt(account.lastSyncedAt)}</span>
			);
		case "sign_in":
			return (
				<a
					href={store.ordersUrl}
					target="_blank"
					rel="noreferrer"
					className="text-right text-warning underline underline-offset-2 hover:text-foreground"
				>
					Sign in to {store.name} to resume
				</a>
			);
		case "failed":
			return (
				<span className="text-right text-negative">
					Failed{account.syncError ? `: ${account.syncError}` : ""}
				</span>
			);
	}
}
