import { useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { ChargeItemPicker } from "@/components/drawers/order/charge-item-picker";
import { ReplaceDialog } from "@/components/drawers/order/replace-dialog";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { useApplyCharge } from "@/hooks/use-retail";
import { useUndoWithToast } from "@/hooks/use-undo-charge";
import { errorText } from "@/lib/error-text";
import { formatLongDate, formatMoney } from "@/lib/format";
import type { ChargeDetail, RetailOrderDetail } from "@/types";

/** The server refuses to replace what the User set by hand until they confirm. */
const SET_BY_HAND_STATUS = 409;

type Props = { order: RetailOrderDetail; charge: ChargeDetail };

/** Asks only for what is still unclear about a charge, then applies it. */
export function ChargeForm({ order, charge }: Props) {
	const apply = useApplyCharge();
	const { undo } = useUndoWithToast();
	const [transactionId, setTransactionId] = useState("");
	const [itemIds, setItemIds] = useState<string[]>([]);
	const [partId, setPartId] = useState("");
	const [isConfirming, setConfirming] = useState(false);

	const needsTransaction = !charge.transaction;
	const needsItems = charge.kind === "charge" && charge.itemIds.length === 0;
	const needsPart =
		charge.kind === "refund" && charge.reason !== "ready" && charge.parts.length > 1;
	const paidIds = needsItems ? itemIds : charge.itemIds;
	const isMissingCategory =
		charge.kind === "charge" &&
		order.items.some((item) => paidIds.includes(item.id) && item.price > 0 && !item.category);
	const isIncomplete =
		(needsTransaction && !transactionId) ||
		(needsItems && itemIds.length === 0) ||
		(needsPart && !partId) ||
		isMissingCategory;

	// Awaited, because this form unmounts as soon as the charge is applied.
	async function onApply(replace: boolean) {
		setConfirming(false);
		try {
			await apply.mutateAsync({
				id: charge.id,
				transactionId: transactionId || undefined,
				itemIds: needsItems ? itemIds : undefined,
				partId: partId || undefined,
				replace,
			});
			toast.success(charge.kind === "refund" ? "Refund linked" : "Order applied", {
				action: { label: "Undo", onClick: () => void undo(charge.id) },
			});
		} catch (error) {
			if (error instanceof ApiError && error.status === SET_BY_HAND_STATUS) {
				setConfirming(true);
				return;
			}
			toast.error(errorText(error, "Could not apply this charge"));
		}
	}

	return (
		<div className="flex flex-col gap-2">
			{needsTransaction ? (
				<SelectField
					aria-label="Transaction"
					value={transactionId}
					onValueChange={setTransactionId}
					options={[
						{ value: "", label: "Pick a Transaction" },
						...charge.candidates.map((row) => ({
							value: row.id,
							label: `${row.merchantName ?? row.name}, ${formatLongDate(row.date)}`,
						})),
					]}
				/>
			) : null}
			{needsItems ? (
				<ChargeItemPicker items={order.items} selected={itemIds} onChange={setItemIds} />
			) : null}
			{needsPart ? (
				<SelectField
					aria-label="Part it pays back"
					value={partId}
					onValueChange={setPartId}
					options={[
						{ value: "", label: "Pick a part" },
						...charge.parts.map((part) => ({
							value: part.id,
							label: `${part.category?.name ?? "Uncategorized"}, ${formatMoney(Math.abs(part.amount), order.currency)}`,
						})),
					]}
				/>
			) : null}
			<Button
				size="sm"
				className="self-start"
				disabled={isIncomplete || apply.isPending}
				onClick={() => void onApply(false)}
			>
				{apply.isPending ? "Applying…" : "Apply"}
			</Button>
			<ReplaceDialog
				open={isConfirming}
				onCancel={() => setConfirming(false)}
				onConfirm={() => void onApply(true)}
			/>
		</div>
	);
}
