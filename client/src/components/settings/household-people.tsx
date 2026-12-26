import { AddPersonRow } from "@/components/settings/add-person-row";
import { HouseholdPersonRow } from "@/components/settings/household-person-row";
import { LeaveHouseholdButton } from "@/components/settings/leave-household-button";
import type { Household } from "@/types/household";

export function HouseholdPeople({ household }: { household: Household }) {
	const { people, ownerName } = household;
	const isOwner = household.role === "owner";
	const isShared = people.some((person) => person.hasLogin && !person.isOwner);
	return (
		<>
			{people.length === 1 ? (
				<p className="text-sm text-muted-foreground">
					Add the people you share Money with. They don't need a login.
				</p>
			) : null}
			<ul aria-label="People" className="flex flex-col divide-y divide-border">
				{people.map((person) => (
					<HouseholdPersonRow
						key={person.id}
						person={person}
						isShared={isShared}
						canManage={isOwner}
					/>
				))}
			</ul>
			{isOwner ? <AddPersonRow /> : <LeaveHouseholdButton ownerName={ownerName} />}
		</>
	);
}
