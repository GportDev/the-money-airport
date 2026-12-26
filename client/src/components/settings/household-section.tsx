import { AddPersonRow } from "@/components/settings/add-person-row";
import { HouseholdPersonRow } from "@/components/settings/household-person-row";
import { SettingsSection } from "@/components/settings/settings-section";
import { QueryError } from "@/components/ui/query-error";
import { SkeletonGroup, SkeletonRows } from "@/components/ui/skeleton";
import { useHousehold } from "@/hooks/use-household";

const SKELETON_ROWS = 2;

/** The people Transactions can be marked to. */
export function HouseholdSection() {
	const household = useHousehold();
	return (
		<SettingsSection title="Household">
			{household.isPending ? (
				<SkeletonGroup label="Loading household">
					<SkeletonRows count={SKELETON_ROWS} />
				</SkeletonGroup>
			) : null}
			{household.isError ? (
				<QueryError
					message="Could not load your household."
					isRetrying={household.isFetching}
					onRetry={() => void household.refetch()}
				/>
			) : null}
			{household.data ? (
				<>
					{household.data.people.length === 1 ? (
						<p className="text-sm text-muted-foreground">
							Add the people you share Money with. They don't need a login.
						</p>
					) : null}
					<ul aria-label="People" className="flex flex-col divide-y divide-border">
						{household.data.people.map((person) => (
							<HouseholdPersonRow key={person.id} person={person} />
						))}
					</ul>
					<AddPersonRow />
				</>
			) : null}
		</SettingsSection>
	);
}
