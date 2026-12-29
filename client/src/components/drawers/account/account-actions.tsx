import { toast } from "sonner";
import { reconnectItem } from "@/api/plaid";
import { reconnectBank } from "@/api/pluggy";
import { ConnectPlaidButton } from "@/components/accounts/connect-plaid-button";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/error-text";
import type { BankAccount } from "@/types";

export type AccountActionHandlers = {
	onDelete?: () => void;
	onDisconnect?: () => void;
	onReconnected?: () => void;
	onFixBank?: (account: BankAccount) => void;
};

type Props = AccountActionHandlers & { account: BankAccount };

/** Delete (manual), Disconnect (linked), and the Reconnect paths for a link that is off or broken. */
export function AccountActions({ account, onDelete, onDisconnect, onReconnected }: Props) {
	const itemId = account.plaidItemId;
	const bank = account.pluggyConnection;
	const canDisconnect = account.source === "plaid" || bank?.status === "active";
	return (
		<div className="flex flex-wrap gap-2 px-4">
			{account.source === "manual" && onDelete ? (
				<Button variant="danger-outline" size="sm" type="button" onClick={onDelete}>
					Delete
				</Button>
			) : null}
			{canDisconnect && onDisconnect ? (
				<Button variant="danger-outline" size="sm" type="button" onClick={onDisconnect}>
					Disconnect
				</Button>
			) : null}
			{itemId && account.plaidItemStatus === "disconnected" && onReconnected ? (
				<Button
					variant="outline"
					size="sm"
					type="button"
					onClick={() => void reconnectItem(itemId).then(onReconnected)}
				>
					Reconnect
				</Button>
			) : null}
			{bank?.status === "disconnected" && onReconnected ? (
				<Button
					variant="outline"
					size="sm"
					type="button"
					onClick={() =>
						toast.promise(reconnectBank(bank.id).then(onReconnected), {
							loading: "Reconnecting…",
							success: `${account.institutionName ?? "Bank"} reconnected`,
							error: (error) => errorText(error, "Could not reconnect"),
						})
					}
				>
					Reconnect
				</Button>
			) : null}
			{itemId && account.errorCode === "ITEM_LOGIN_REQUIRED" ? (
				<ConnectPlaidButton
					itemId={itemId}
					label="Reconnect with Plaid"
					onDone={() => onReconnected?.()}
				/>
			) : null}
		</div>
	);
}
