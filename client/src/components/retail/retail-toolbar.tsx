import { CheckCheck, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ConnectStoreButton } from "@/components/retail/connect-store-button";
import { ExtensionSteps } from "@/components/retail/extension-steps";
import { Button } from "@/components/ui/button";
import { Toolbar, ToolbarSpacer } from "@/components/ui/toolbar";
import { useApplyAllCharges } from "@/hooks/use-retail";
import { useRetailExtension } from "@/hooks/use-retail-extension";
import { useStoreSync } from "@/hooks/use-store-sync";
import { cn } from "@/lib/cn";
import { errorText } from "@/lib/error-text";

/** Sync and Apply all. Without the extension in this browser, how to install it. */
export function RetailToolbar() {
	const extension = useRetailExtension();
	const { sync, isSyncing } = useStoreSync();
	const applyAll = useApplyAllCharges();
	const accountIds = extension.data?.map((account) => account.id) ?? [];

	function onApplyAll() {
		toast.promise(applyAll.mutateAsync(undefined), {
			loading: "Applying…",
			success: ({ applied, left }) => `${applied} applied, ${left} left to review`,
			error: (error) => errorText(error, "Could not apply the orders"),
		});
	}

	return (
		<>
			<Toolbar aria-label="Retail Sync actions">
				{accountIds.length > 0 ? (
					<Button variant="ghost" size="sm" disabled={isSyncing} onClick={() => sync(accountIds)}>
						<RefreshCw aria-hidden className={cn("size-3.5", isSyncing && "animate-spin")} />
						Sync now
					</Button>
				) : null}
				<Button variant="ghost" size="sm" disabled={applyAll.isPending} onClick={onApplyAll}>
					<CheckCheck aria-hidden className="size-3.5" />
					Apply all
				</Button>
				<ToolbarSpacer />
				{extension.data ? <ConnectStoreButton variant="ghost" size="sm" /> : null}
			</Toolbar>
			{extension.data === null ? (
				<section
					aria-labelledby="install-heading"
					className="mb-4 flex flex-col gap-2 rounded-xl border border-border bg-card p-4"
				>
					<h2 id="install-heading" className="text-sm font-medium">
						This browser does not have the Retail Sync extension
					</h2>
					<ExtensionSteps />
				</section>
			) : null}
		</>
	);
}
