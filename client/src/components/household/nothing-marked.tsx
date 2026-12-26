import { UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { type PersonView, SHARED } from "@/hooks/use-person-view";

type Props = { view: PersonView; className?: string };

export function nothingMarkedText({ person, name }: PersonView) {
	return person === SHARED ? "Nothing Shared here." : `Nothing marked to ${name} here.`;
}

/** The empty state of a person's view, with the way back to everyone. */
export function NothingMarked({ view, className }: Props) {
	return (
		<EmptyState
			className={className}
			icon={UserRound}
			title={nothingMarkedText(view)}
			description="Open a Transaction to change who it is marked to."
			action={<Button onClick={view.showEveryone}>Show everyone</Button>}
		/>
	);
}
