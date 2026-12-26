import { Ellipsis } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SyncStateText } from "@/components/retail/sync-state-text";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InlineText } from "@/components/ui/inline-text";
import { useDisconnectRetailAccount, useRenameRetailAccount } from "@/hooks/use-retail";
import { useStoreSync } from "@/hooks/use-store-sync";
import { errorText } from "@/lib/error-text";
import { STORES } from "@/lib/retail";
import type { RetailAccount } from "@/types";

const LABEL_MAX_LENGTH = 60;

type Props = {
	account: RetailAccount;
	/** This browser's extension reads the account, so it can sync it now. */
	isSyncedHere: boolean;
};

export function StoreAccountRow({ account, isSyncedHere }: Props) {
	const rename = useRenameRetailAccount();
	const disconnect = useDisconnectRetailAccount();
	const { sync, isSyncing } = useStoreSync();
	const [isConfirming, setConfirming] = useState(false);

	async function saveLabel(label: string) {
		try {
			await rename.mutateAsync({ id: account.id, label });
		} catch (error) {
			throw new Error(errorText(error, "Could not rename the store account"));
		}
	}

	// Awaited, because the row unmounts once its account is gone.
	async function onDisconnect() {
		setConfirming(false);
		try {
			await disconnect.mutateAsync(account.id);
			toast.success(`${account.label} disconnected`);
		} catch (error) {
			toast.error(errorText(error, "Could not disconnect the store account"));
		}
	}

	return (
		<li className="flex items-center gap-3 px-3 py-2.5 text-sm">
			<div className="flex min-w-0 flex-1 flex-col">
				<InlineText
					aria-label={`Name of ${account.label}`}
					maxLength={LABEL_MAX_LENGTH}
					value={account.label}
					onCommit={saveLabel}
					className="-ml-2 max-w-72 font-medium"
				/>
				<span className="text-xs text-muted-foreground">{STORES[account.store].name}</span>
			</div>
			<SyncStateText account={account} />
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={`Actions for ${account.label}`}
						disabled={disconnect.isPending}
						className="text-muted-foreground"
					>
						<Ellipsis aria-hidden className="size-4" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					{isSyncedHere ? (
						<DropdownMenuItem disabled={isSyncing} onSelect={() => sync([account.id], true)}>
							Sync older orders
						</DropdownMenuItem>
					) : null}
					<DropdownMenuItem className="text-negative" onSelect={() => setConfirming(true)}>
						Disconnect
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			{isConfirming ? (
				<ConfirmDialog
					title={`Disconnect ${account.label}? Its orders are deleted. Split Transactions stay split.`}
					confirmLabel="Disconnect"
					onCancel={() => setConfirming(false)}
					onConfirm={() => void onDisconnect()}
				/>
			) : null}
		</li>
	);
}
