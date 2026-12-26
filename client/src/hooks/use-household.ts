import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addPerson, deletePerson, getHousehold, renamePerson } from "@/api/household";

export function useHousehold() {
	return useQuery({
		queryKey: ["household"],
		queryFn: getHousehold,
		staleTime: 30 * 60 * 1000,
	});
}

function useHouseholdMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: fn,
		// Waited on, so a row shows its saved state before the control stops being busy.
		onSuccess: () => client.invalidateQueries({ queryKey: ["household"] }),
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
