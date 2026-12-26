import { PersonInvite } from "@/components/settings/person-invite";
import { RemoveAccessButton } from "@/components/settings/remove-access-button";
import type { HouseholdPerson } from "@/types/household";

/** What the Owner can do about a person's login: invite them, or take the access away. */
export function PersonAccess({ person }: { person: HouseholdPerson }) {
	return (
		<div className="flex flex-col items-start gap-2 pl-13">
			{person.hasLogin ? <RemoveAccessButton person={person} /> : <PersonInvite person={person} />}
		</div>
	);
}
