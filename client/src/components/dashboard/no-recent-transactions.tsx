import { nothingMarkedText } from "@/components/household/nothing-marked";
import { Button } from "@/components/ui/button";
import type { PersonView } from "@/hooks/use-person-view";

export function NoRecentTransactions({ view }: { view: PersonView }) {
	if (!view.person) {
		return <p className="text-sm text-muted-foreground">No transactions yet.</p>;
	}
	return (
		<div className="flex flex-wrap items-center justify-between gap-2">
			<p className="text-sm text-muted-foreground">{nothingMarkedText(view)}</p>
			<Button variant="outline" size="sm" onClick={view.showEveryone}>
				Show everyone
			</Button>
		</div>
	);
}
