import { Package } from "lucide-react";
import { ConnectStoreButton } from "@/components/retail/connect-store-button";
import { OrderRow } from "@/components/retail/order-row";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryError } from "@/components/ui/query-error";
import { SkeletonGroup, SkeletonRows } from "@/components/ui/skeleton";
import { useRetailOrders } from "@/hooks/use-retail";
import { useRetailExtension } from "@/hooks/use-retail-extension";

type Props = { onOpen: (orderId: string) => void };

/** Store orders, newest first. */
export function OrderList({ onOpen }: Props) {
	const orders = useRetailOrders();
	const extension = useRetailExtension();
	if (orders.isPending) {
		return (
			<SkeletonGroup label="Loading orders">
				<SkeletonRows count={6} />
			</SkeletonGroup>
		);
	}
	if (orders.isError) {
		return (
			<QueryError
				message="Could not load your orders."
				isRetrying={orders.isFetching}
				onRetry={() => void orders.refetch()}
			/>
		);
	}
	const items = orders.data.pages.flatMap((page) => page.data);
	if (items.length === 0) {
		return (
			<EmptyState
				icon={Package}
				title="No orders yet"
				description="Orders show up here as each store syncs."
				action={extension.data ? <ConnectStoreButton variant="outline" /> : null}
			/>
		);
	}
	return (
		<>
			<ul
				aria-label="Orders"
				className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card px-1"
			>
				{items.map((order) => (
					<OrderRow key={order.id} order={order} onOpen={() => onOpen(order.id)} />
				))}
			</ul>
			{orders.hasNextPage ? (
				<div className="flex justify-center py-4">
					<Button
						variant="outline"
						disabled={orders.isFetchingNextPage}
						onClick={() => void orders.fetchNextPage()}
					>
						{orders.isFetchingNextPage ? "Loading…" : "Show more orders"}
					</Button>
				</div>
			) : null}
		</>
	);
}
