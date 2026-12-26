import { useState } from "react";
import { OrderDrawer } from "@/components/drawers/order-drawer";
import { TransactionDrawer } from "@/components/drawers/transaction-drawer";
import { ConnectStore } from "@/components/retail/connect-store";
import { OrderList } from "@/components/retail/order-list";
import { RetailSkeleton } from "@/components/retail/retail-skeleton";
import { RetailToolbar } from "@/components/retail/retail-toolbar";
import { StoreAccounts } from "@/components/retail/store-accounts";
import { QueryError } from "@/components/ui/query-error";
import { useRetailAccounts } from "@/hooks/use-retail";
import { useRefreshAfterSync } from "@/hooks/use-retail-extension";

type OpenDrawer = { kind: "order" | "transaction"; id: string };

/** The Retail Sync view of Transactions: connected stores, then their orders. */
export function RetailSyncTab() {
	const accounts = useRetailAccounts();
	const [drawer, setDrawer] = useState<OpenDrawer | null>(null);
	useRefreshAfterSync(accounts.data);

	if (accounts.isPending) return <RetailSkeleton />;
	if (accounts.isError) {
		return (
			<QueryError
				message="Could not load your stores."
				isRetrying={accounts.isFetching}
				onRetry={() => void accounts.refetch()}
			/>
		);
	}
	if (accounts.data.length === 0) return <ConnectStore />;

	const openTransaction = (id: string) => setDrawer({ kind: "transaction", id });
	return (
		<>
			<RetailToolbar />
			<StoreAccounts accounts={accounts.data} />
			<OrderList onOpen={(id) => setDrawer({ kind: "order", id })} />
			{drawer?.kind === "order" ? (
				<OrderDrawer
					key={drawer.id}
					orderId={drawer.id}
					onClose={() => setDrawer(null)}
					onOpenTransaction={openTransaction}
				/>
			) : null}
			{drawer?.kind === "transaction" ? (
				<TransactionDrawer
					key={drawer.id}
					transactionId={drawer.id}
					onClose={() => setDrawer(null)}
					onOpenSimilar={openTransaction}
				/>
			) : null}
		</>
	);
}
