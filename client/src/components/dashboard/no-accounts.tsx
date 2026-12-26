import { Landmark } from "lucide-react";
import { Link } from "react-router";
import { ConnectPlaidButton } from "@/components/accounts/connect-plaid-button";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useIsMember } from "@/hooks/use-household";

export function NoAccounts() {
	const isMember = useIsMember();
	if (isMember) {
		return (
			<EmptyState
				icon={Landmark}
				title="No accounts yet"
				description="Add a manual account to see your budget, spending, and net worth here."
				action={
					<Button asChild>
						<Link to="/accounts">Add a manual account</Link>
					</Button>
				}
			/>
		);
	}
	return (
		<EmptyState
			icon={Landmark}
			title="Connect an account"
			description="Link a bank to see your budget, spending, and net worth here."
			action={<ConnectPlaidButton onDone={() => undefined} label="Connect an account" />}
		>
			<Link to="/accounts" className="text-sm underline hover:text-primary">
				Or add a manual account
			</Link>
		</EmptyState>
	);
}
