import { Badge } from "@/components/ui/badge";
import type { HouseholdPerson } from "@/types/household";

type Props = { person: HouseholdPerson; isShared: boolean };

/** You, and once someone joined, who owns the books and who is a Member. */
export function PersonTags({ person, isShared }: Props) {
	const isMember = person.hasLogin && !person.isOwner;
	return (
		<>
			{person.isYou ? <Badge>You</Badge> : null}
			{person.isOwner && isShared ? <Badge>Owner</Badge> : null}
			{isMember ? <Badge>Member</Badge> : null}
		</>
	);
}
