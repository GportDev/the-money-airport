import { DeletePersonButton } from "@/components/settings/delete-person-button";
import { PersonAccess } from "@/components/settings/person-access";
import { PersonName } from "@/components/settings/person-name";
import { PersonTags } from "@/components/settings/person-tags";
import { ProfileAvatar } from "@/components/settings/profile-avatar";
import type { HouseholdPerson } from "@/types/household";

type Props = {
	person: HouseholdPerson;
	/** Someone besides the Owner has a login. */
	isShared: boolean;
	/** Only the Owner changes people and access. */
	canManage: boolean;
};

export function HouseholdPersonRow({ person, isShared, canManage }: Props) {
	return (
		<li aria-label={person.name} className="flex flex-col gap-2 py-2">
			<div className="flex items-center gap-3">
				<ProfileAvatar name={person.name} className="size-8 text-xs" />
				<div className="min-w-0 flex-1">
					<PersonName person={person} canManage={canManage} />
					{person.email && isShared ? (
						<p className="truncate px-2 text-xs text-muted-foreground">{person.email}</p>
					) : null}
				</div>
				<PersonTags person={person} isShared={isShared} />
				{canManage && !person.hasLogin ? <DeletePersonButton person={person} /> : null}
			</div>
			{canManage && !person.isOwner ? <PersonAccess person={person} /> : null}
		</li>
	);
}
