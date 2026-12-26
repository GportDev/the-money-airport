import { Amount } from "@/components/ui/amount";
import { formatMoney } from "@/lib/format";
import type { RetailOrderDetail } from "@/types";

/** Tax, shipping, and what a gift card or points paid, when the store says so. */
export function OrderTotals({ order }: { order: RetailOrderDetail }) {
	const rows = [
		{ label: "Tax", amount: order.tax },
		{ label: "Shipping", amount: order.shipping },
		{ label: "Gift card or points", amount: order.paidOtherwise ? -order.paidOtherwise : null },
		{ label: "Total", amount: order.total },
	].filter((row) => row.amount !== null);
	return (
		<dl className="flex flex-col gap-1 border-t border-border pt-2 text-sm">
			{rows.map(({ label, amount }) => (
				<div
					key={label}
					className="flex justify-between text-muted-foreground last:font-medium last:text-foreground"
				>
					<dt>{label}</dt>
					<dd>
						<Amount>{formatMoney(amount ?? 0, order.currency)}</Amount>
					</dd>
				</div>
			))}
		</dl>
	);
}
