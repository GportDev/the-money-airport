import { ExternalLink } from "lucide-react";
import { SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatLongDate } from "@/lib/format";
import { STORES } from "@/lib/retail";
import type { RetailOrderDetail } from "@/types";

export function OrderHeader({ order }: { order: RetailOrderDetail }) {
	const store = STORES[order.account.store].name;
	return (
		<SheetHeader className="gap-1 pr-12">
			<SheetTitle className="text-xl tracking-tight">{store}</SheetTitle>
			<SheetDescription>
				{formatLongDate(order.orderedOn)} · {order.account.label}
			</SheetDescription>
			<a
				href={order.url}
				target="_blank"
				rel="noreferrer"
				className="inline-flex items-center gap-1 self-start text-sm text-primary underline-offset-2 hover:underline"
			>
				Order {order.orderNumber} on {store}
				<ExternalLink aria-hidden className="size-3.5" />
			</a>
		</SheetHeader>
	);
}
