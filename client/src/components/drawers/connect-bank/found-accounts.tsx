import { useState } from "react";
import { FoundAccountRow } from "@/components/drawers/connect-bank/found-account-row";
import { Button } from "@/components/ui/button";
import type { FoundBankAccounts } from "@/types";

type Props = {
	found: FoundBankAccounts;
	isConnecting: boolean;
	onConnect: (accountIds: string[]) => void;
};

/** What Pluggy returned for one Item ID: accounts to add or skip, and the ones the app can't add. */
export function FoundAccounts({ found, isConnecting, onConnect }: Props) {
	const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
	const chosen = found.accounts.filter((account) => !skipped.has(account.pluggyAccountId));

	function choose(id: string, isAdded: boolean) {
		const next = new Set(skipped);
		if (isAdded) next.delete(id);
		else next.add(id);
		setSkipped(next);
	}

	return (
		<section aria-label="Accounts found" className="flex flex-col gap-3 px-4">
			{found.accounts.length > 0 ? (
				<ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
					{found.accounts.map((account) => (
						<FoundAccountRow
							key={account.pluggyAccountId}
							account={account}
							isAdded={!skipped.has(account.pluggyAccountId)}
							onChange={(isAdded) => choose(account.pluggyAccountId, isAdded)}
						/>
					))}
				</ul>
			) : (
				<p className="text-sm">{emptyMessage(found)}</p>
			)}
			{found.unavailable.map((account) => (
				<p key={account.name} className="text-xs text-muted-foreground">
					{account.name} was not added. {account.reason}
				</p>
			))}
			{found.accounts.length > 0 ? (
				<>
					<p className="text-xs text-muted-foreground">
						Skip an account you already keep by hand, or it counts twice.
					</p>
					<Button
						disabled={chosen.length === 0 || isConnecting}
						onClick={() => onConnect(chosen.map((account) => account.pluggyAccountId))}
					>
						{isConnecting ? "Connecting…" : "Connect"}
					</Button>
				</>
			) : null}
		</section>
	);
}

function emptyMessage(found: FoundBankAccounts) {
	return found.bankName
		? "All accounts from this bank are already added."
		: "Pluggy found no account to add in this connection.";
}
