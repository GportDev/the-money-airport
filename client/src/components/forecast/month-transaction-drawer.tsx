import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { TransactionDrawer } from "@/components/drawers/transaction-drawer";
import { useDeleteTransaction } from "@/hooks/use-transactions";
import type { TransactionDetail } from "@/types";

type Props = {
	/** A Transaction id, or "add" for a new one. */
	transactionId: string;
	onClose: () => void;
	onOpenOther: (id: string) => void;
};

/** The transaction drawer opened from the Month, with its delete confirmation. */
export function MonthTransactionDrawer({ transactionId, onClose, onOpenOther }: Props) {
	const remove = useDeleteTransaction();
	const [pendingDelete, setPendingDelete] = useState<TransactionDetail | null>(null);

	if (pendingDelete) {
		return (
			<ConfirmDialog
				title={`Delete ${pendingDelete.name}?`}
				onCancel={() => {
					setPendingDelete(null);
					onClose();
				}}
				onConfirm={() => {
					void remove.mutateAsync(pendingDelete.id).finally(() => {
						setPendingDelete(null);
						onClose();
					});
				}}
			/>
		);
	}
	return (
		<TransactionDrawer
			key={transactionId}
			transactionId={transactionId === "add" ? null : transactionId}
			onClose={onClose}
			onOpenSimilar={onOpenOther}
			onDelete={setPendingDelete}
		/>
	);
}
