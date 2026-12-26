import { InlineText } from "@/components/ui/inline-text";
import { useRenamePerson } from "@/hooks/use-household";
import { errorText } from "@/lib/error-text";
import type { HouseholdPerson } from "@/types/household";

type Props = { person: HouseholdPerson; canManage: boolean };

/** The name, edited in place by the Owner. */
export function PersonName({ person, canManage }: Props) {
	const rename = useRenamePerson();

	async function saveName(name: string) {
		try {
			await rename.mutateAsync({ id: person.id, name });
		} catch (error) {
			throw new Error(errorText(error, "Could not save the name"));
		}
	}

	if (!canManage) {
		return <p className="truncate px-2 text-sm">{person.name}</p>;
	}
	return (
		<InlineText aria-label={`Name of ${person.name}`} value={person.name} onCommit={saveName} />
	);
}
