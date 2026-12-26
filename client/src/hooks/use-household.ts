import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	addPerson,
	cancelInvite,
	deletePerson,
	getHousehold,
	invitePerson,
	leaveHousehold,
	removeAccess,
	renamePerson,
} from "@/api/household";
import { invalidateLedger } from "@/lib/invalidate";
import type { HouseholdPerson } from "@/types/household";

const NOBODY: HouseholdPerson[] = [];

export function useHousehold() {
	return useQuery({
		queryKey: ["household"],
		queryFn: getHousehold,
		staleTime: 30 * 60 * 1000,
	});
}

/** True in someone else's books, where the Owner-only controls are hidden. */
export function useIsMember() {
	return useHousehold().data?.role === "member";
}

/** The people to choose from. Empty while the User is alone, which hides every Person control. */
export function useMarkablePeople() {
	const people = useHousehold().data?.people ?? NOBODY;
	return people.length > 1 ? people : NOBODY;
}

function useHouseholdMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: fn,
		onSuccess: () => {
			// Transactions carry the person's name, and lose it when the person is deleted.
			void invalidateLedger(client);
			// Waited on, so a row shows its saved state before the control stops being busy.
			return client.invalidateQueries({ queryKey: ["household"] });
		},
	});
}

export function useAddPerson() {
	return useHouseholdMutation((name: string) => addPerson(name));
}

export function useRenamePerson() {
	return useHouseholdMutation(({ id, name }: { id: string; name: string }) =>
		renamePerson(id, name),
	);
}

export function useDeletePerson() {
	return useHouseholdMutation((id: string) => deletePerson(id));
}

export function useInvitePerson() {
	return useHouseholdMutation(({ id, email }: { id: string; email: string }) =>
		invitePerson(id, email),
	);
}

export function useCancelInvite() {
	return useHouseholdMutation((id: string) => cancelInvite(id));
}

export function useRemoveAccess() {
	return useHouseholdMutation((id: string) => removeAccess(id));
}

/** Nothing is refetched: the page reloads into the login's own books. */
export function useLeaveHousehold() {
	return useMutation({ mutationFn: leaveHousehold });
}
