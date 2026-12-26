import { Users } from "lucide-react";
import { SelectField } from "@/components/ui/select-field";
import { useMarkablePeople } from "@/hooks/use-household";
import { type PersonView, SHARED } from "@/hooks/use-person-view";

type Props = { view: PersonView; variant?: "outline" | "ghost" };

/** Switches a page between everyone, the Shared Transactions, and one person's. */
export function PersonPicker({ view, variant = "ghost" }: Props) {
	const people = useMarkablePeople();
	if (people.length === 0) return null;
	return (
		<SelectField
			aria-label="View by person"
			variant={variant}
			lead={<Users aria-hidden className="size-3.5" />}
			value={view.person ?? ""}
			options={[
				{ value: "", label: "Everyone" },
				{ value: SHARED, label: "Shared" },
				...people.map((person) => ({ value: person.id, label: person.name })),
			]}
			onValueChange={(value) => view.pick(value || undefined)}
		/>
	);
}
