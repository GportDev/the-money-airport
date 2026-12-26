import { OrderCharge } from "@/components/drawers/order/order-charge";
import { OrderHeader } from "@/components/drawers/order/order-header";
import { OrderItemRow } from "@/components/drawers/order/order-item-row";
import { OrderTotals } from "@/components/drawers/order/order-totals";
import { QueryError } from "@/components/ui/query-error";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	useSheetClose,
} from "@/components/ui/sheet";
import { SkeletonGroup, SkeletonRows } from "@/components/ui/skeleton";
import { useRetailOrder } from "@/hooks/use-retail";
import type { RetailOrderDetail } from "@/types";

type Props = {
	orderId: string;
	onClose: () => void;
	onOpenTransaction: (transactionId: string) => void;
};

/** One store order: its items with their Categories, and what each charge became. */
export function OrderDrawer({ orderId, onClose, onOpenTransaction }: Props) {
	const order = useRetailOrder(orderId);
	const { sheet, close } = useSheetClose(onClose);
	return (
		<Sheet {...sheet}>
			<SheetContent className="overflow-y-auto pb-4">
				{order.data ? (
					<OrderDetail
						order={order.data}
						onOpenTransaction={(id) => close(() => onOpenTransaction(id))}
					/>
				) : (
					<>
						<SheetHeader>
							<SheetTitle>Order</SheetTitle>
							<SheetDescription className="sr-only">Order detail</SheetDescription>
						</SheetHeader>
						{order.isError ? (
							<QueryError
								className="mx-4"
								message="Could not load this order."
								isRetrying={order.isFetching}
								onRetry={() => void order.refetch()}
							/>
						) : (
							<SkeletonGroup label="Loading order" className="px-4">
								<SkeletonRows count={4} />
							</SkeletonGroup>
						)}
					</>
				)}
			</SheetContent>
		</Sheet>
	);
}

function OrderDetail({
	order,
	onOpenTransaction,
}: {
	order: RetailOrderDetail;
	onOpenTransaction: (transactionId: string) => void;
}) {
	return (
		<>
			<OrderHeader order={order} />
			<section aria-labelledby="order-items-heading" className="flex flex-col gap-1 px-4">
				<h3 id="order-items-heading" className="text-sm font-medium">
					Items
				</h3>
				<ul className="flex flex-col divide-y divide-border">
					{order.items.map((item) => (
						<OrderItemRow key={item.id} item={item} currency={order.currency} />
					))}
				</ul>
				<OrderTotals order={order} />
			</section>
			<section aria-labelledby="order-charges-heading" className="flex flex-col gap-2 px-4">
				<h3 id="order-charges-heading" className="text-sm font-medium">
					Charges
				</h3>
				{order.charges.length === 0 ? (
					<p className="text-sm text-muted-foreground">The store lists no card charge yet.</p>
				) : null}
				{order.charges.map((charge) => (
					<OrderCharge
						key={charge.id}
						order={order}
						charge={charge}
						onOpenTransaction={onOpenTransaction}
					/>
				))}
			</section>
		</>
	);
}
