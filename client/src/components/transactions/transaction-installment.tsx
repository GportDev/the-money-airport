import { CalendarRange } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useRemoveInstallmentPlan } from "@/hooks/use-installments";
import { formatMoney } from "@/lib/format";
import { monthYearLabel } from "@/lib/installments";
import type { TransactionDetail } from "@/types";

type Props = {
	transaction: TransactionDetail;
};

/** "Installment 5 of 24 · $139.29/mo · ends Jun 2027", with a way back to a one-time purchase. */
export function TransactionInstallment({ transaction }: Props) {
	const remove = useRemoveInstallmentPlan();
	const [isConfirmOpen, setConfirmOpen] = useState(false);
	const plan = transaction.installment;
	if (!plan) return null;

	async function onRemove() {
		setConfirmOpen(false);
		try {
			await remove.mutateAsync(transaction.id);
			toast.success("Installment plan removed");
		} catch (_error) {
			toast.error("Could not remove the installment plan");
		}
	}

	return (
		<div className="flex items-center justify-between gap-3 px-4 text-sm">
			<p className="flex items-center gap-2 text-muted-foreground">
				<CalendarRange aria-hidden className="size-4" />
				Installment {plan.number} of {plan.count} ·{" "}
				{formatMoney(plan.installmentAmount, transaction.isoCurrencyCode)}/mo · ends{" "}
				{monthYearLabel(plan.lastMonth)}
			</p>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				disabled={remove.isPending}
				onClick={() => setConfirmOpen(true)}
			>
				Remove plan
			</Button>
			{isConfirmOpen ? (
				<ConfirmDialog
					title="Remove the installment plan? The purchase counts in full on one Statement."
					confirmLabel="Remove"
					onCancel={() => setConfirmOpen(false)}
					onConfirm={() => void onRemove()}
				/>
			) : null}
		</div>
	);
}
