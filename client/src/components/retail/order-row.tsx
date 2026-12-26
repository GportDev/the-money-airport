import { ChargeStatusBadge } from "@/components/retail/charge-status-badge";
import { Amount } from "@/components/ui/amount";
import { formatLongDate, formatMoney } from "@/lib/format";
import { countOf, REASON_TEXT, STORES } from "@/lib/retail";
import type { RetailOrderListItem } from "@/types";

type Props = { order: RetailOrderListItem; onOpen: () => void };

/** One order: store, date, first items, total, and a status for each of its charges. */
export function OrderRow({ order, onOpen }: Props) {
	const next = order.charges.find((charge) => charge.reason)?.reason;
	return (
		<li>
			<button
				type="button"
				onClick={onOpen}
				className="flex w-full items-start justify-between gap-4 px-3 py-3 text-left text-sm row-hover"
			>
				<span className="flex min-w-0 flex-col gap-0.5">
					<span className="font-medium">
						{STORES[order.account.store].name}
						<span className="font-normal text-muted-foreground"> · {order.account.label}</span>
					</span>
					<span className="truncate">{order.titles.join(", ")}</span>
					<span className="text-xs text-muted-foreground">
						{formatLongDate(order.orderedOn)} · {countOf(order.itemCount, "item")}
						{next ? ` · ${REASON_TEXT[next]}` : ""}
					</span>
				</span>
				<span className="flex shrink-0 flex-col items-end gap-1">
					<Amount>{formatMoney(order.total, order.currency)}</Amount>
					{order.charges.map((charge) => (
						<ChargeStatusBadge key={charge.id} status={charge.status} />
					))}
					{order.charges.length === 0 && order.status ? (
						<ChargeStatusBadge status={order.status} />
					) : null}
				</span>
			</button>
		</li>
	);
}
