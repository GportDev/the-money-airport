import { StoreAccountRow } from "@/components/retail/store-account-row";
import { useRetailExtension } from "@/hooks/use-retail-extension";
import type { RetailAccount } from "@/types";

type Props = { accounts: RetailAccount[] };

export function StoreAccounts({ accounts }: Props) {
	const extension = useRetailExtension();
	const syncedHere = new Set(extension.data?.map((account) => account.id));
	return (
		<ul
			aria-label="Store accounts"
			className="mb-4 flex flex-col divide-y divide-border rounded-xl border border-border bg-card px-1"
		>
			{accounts.map((account) => (
				<StoreAccountRow
					key={account.id}
					account={account}
					isSyncedHere={syncedHere.has(account.id)}
				/>
			))}
		</ul>
	);
}
