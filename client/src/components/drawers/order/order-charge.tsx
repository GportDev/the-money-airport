import { ChargeForm } from "@/components/drawers/order/charge-form";
import { ChargeStatusBadge } from "@/components/retail/charge-status-badge";
import { TransactionLink } from "@/components/transactions/transaction-link";
import { Amount } from "@/components/ui/amount";
import { Button } from "@/components/ui/button";
import { useUndoWithToast } from "@/hooks/use-undo-charge";
import { formatLongDate, formatMoney } from "@/lib/format";
import { REASON_TEXT } from "@/lib/retail";
import type { ChargeDetail, RetailOrderDetail } from "@/types";

type Props = {
	order: RetailOrderDetail;
	charge: ChargeDetail;
	onOpenTransaction: (transactionId: string) => void;
};

/** One charge or refund: its status, its Transaction, and what the User can do with it. */
export function OrderCharge({ order, charge, onOpenTransaction }: Props) {
	const isRefund = charge.kind === "refund";
	const amount = formatMoney(charge.amount, order.currency);
	return (
		<article
			aria-label={`${isRefund ? "Refund" : "Charge"} of ${amount}`}
			className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 text-sm"
		>
			<div className="flex items-start justify-between gap-3">
				<div className="flex flex-col">
					<span className="font-medium">
						{isRefund ? "Refund" : "Charge"} <Amount>{amount}</Amount>
					</span>
					<span className="text-xs text-muted-foreground">
						{formatLongDate(charge.chargedOn)}
						{charge.cardLast4 ? ` · card …${charge.cardLast4}` : ""}
						{charge.isStoreCredit ? " · store credit" : ""}
					</span>
				</div>
				<ChargeStatusBadge status={charge.status} />
			</div>
			<ChargedItems order={order} charge={charge} />
			{charge.reason ? <p className="text-muted-foreground">{REASON_TEXT[charge.reason]}</p> : null}
			{charge.transaction ? (
				<TransactionLink item={charge.transaction} onOpen={onOpenTransaction} />
			) : null}
			{charge.isEdited ? (
				<p className="text-muted-foreground">
					You changed this Transaction later, so Retail Sync leaves it alone.
				</p>
			) : null}
			{charge.canUndo ? <UndoButton chargeId={charge.id} /> : null}
			{canApply(charge) ? <ChargeForm order={order} charge={charge} /> : null}
		</article>
	);
}

function canApply({ status, reason }: ChargeDetail) {
	return (status === "review" || status === "by_you") && reason !== "purchase";
}

/** Which items this charge is for. With a single charge that is every item, so it says nothing. */
function ChargedItems({ order, charge }: Pick<Props, "order" | "charge">) {
	const titles = order.items
		.filter((item) => charge.itemIds.includes(item.id))
		.map((item) => item.title);
	if (order.charges.length === 1 || titles.length === 0) return null;
	return (
		<p className="text-muted-foreground">
			{charge.kind === "refund" ? "For" : "Paid for"} {titles.join(", ")}
		</p>
	);
}

function UndoButton({ chargeId }: { chargeId: string }) {
	const { undo, isPending } = useUndoWithToast();
	return (
		<Button
			variant="outline"
			size="sm"
			className="self-start"
			disabled={isPending}
			onClick={() => void undo(chargeId)}
		>
			{isPending ? "Undoing…" : "Undo"}
		</Button>
	);
}
