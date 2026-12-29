import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { disconnectItem } from "@/api/plaid";
import { disconnectBank } from "@/api/pluggy";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { invalidateLedger } from "@/lib/invalidate";
import type { BankAccount } from "@/types";

type Props = { account: BankAccount; onClose: () => void };

/** Asks before turning off the PlaidItem or Pluggy connection behind an account. */
export function DisconnectAccountDialog({ account, onClose }: Props) {
	const client = useQueryClient();
	const provider = providerOf(account);

	function onConfirm() {
		if (provider) {
			toast.promise(
				provider.disconnect().then(() => invalidateLedger(client)),
				{ success: provider.success, error: "Could not disconnect" },
			);
		}
		onClose();
	}

	return (
		<ConfirmDialog
			title={provider?.title ?? "Disconnect this account? History is kept."}
			confirmLabel="Disconnect"
			onCancel={onClose}
			onConfirm={onConfirm}
		/>
	);
}

function providerOf({ plaidItemId, pluggyConnection, institutionName }: BankAccount) {
	if (plaidItemId) {
		return {
			title: "Disconnect this PlaidItem? History is kept.",
			success: "Disconnected. History is kept.",
			disconnect: () => disconnectItem(plaidItemId),
		};
	}
	if (pluggyConnection) {
		return {
			title: `Disconnect ${institutionName ?? "this bank"}? Every account from it stops updating. History is kept.`,
			success:
				"Disconnected. History is kept. To end Pluggy's access to the bank, use Pluggy Passport.",
			disconnect: () => disconnectBank(pluggyConnection.id),
		};
	}
	return null;
}
