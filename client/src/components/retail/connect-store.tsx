import { ShoppingBag } from "lucide-react";
import { ConnectStoreButton } from "@/components/retail/connect-store-button";
import { ExtensionSteps } from "@/components/retail/extension-steps";
import { RetailSkeleton } from "@/components/retail/retail-skeleton";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useRetailExtension } from "@/hooks/use-retail-extension";

/** Shown until the first store is connected. */
export function ConnectStore() {
	const extension = useRetailExtension();
	if (extension.isPending) return <RetailSkeleton />;
	const isInstalled = Boolean(extension.data);
	return (
		<EmptyState
			icon={ShoppingBag}
			title="See what you bought, not only where"
			description="Retail Sync reads your store orders and splits each Transaction by the Categories of its items."
			action={
				isInstalled ? (
					<ConnectStoreButton />
				) : (
					<Button onClick={() => window.location.reload()}>Reload after installing</Button>
				)
			}
		>
			{isInstalled ? null : <ExtensionSteps />}
		</EmptyState>
	);
}
