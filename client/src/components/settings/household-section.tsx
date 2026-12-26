import { HouseholdPeople } from "@/components/settings/household-people";
import { SettingsSection } from "@/components/settings/settings-section";
import { QueryError } from "@/components/ui/query-error";
import { SkeletonGroup, SkeletonRows } from "@/components/ui/skeleton";
import { useHousehold } from "@/hooks/use-household";

const SKELETON_ROWS = 2;

/** The people Transactions can be marked to, and who can open these books. */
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
			{household.data ? <HouseholdPeople household={household.data} /> : null}
		</SettingsSection>
	);
}
