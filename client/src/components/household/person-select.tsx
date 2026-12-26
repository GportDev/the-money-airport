import { SelectField } from "@/components/ui/select-field";
import { useMarkablePeople } from "@/hooks/use-household";

const SHARED = { value: "", label: "Shared" };

type Props = {
	/** A person's id, "" for Shared, or the value of one of `extraOptions`. */
	value: string;
	onValueChange: (value: string) => void;
	/** Offered before Shared, e.g. "Keep as is". */
	extraOptions?: { value: string; label: string }[];
	/** What "" reads as when it is not Shared. */
	emptyLabel?: string;
	id?: string;
	"aria-label"?: string;
	variant?: "outline" | "ghost";
	className?: string;
};

/** Picks who something is marked to. The caller hides it when nobody is markable. */
export function PersonSelect({ extraOptions = [], emptyLabel, ...props }: Props) {
	const people = useMarkablePeople();
	return (
		<SelectField
			aria-label="Person"
			options={[
				...extraOptions,
				emptyLabel ? { ...SHARED, label: emptyLabel } : SHARED,
				...people.map((person) => ({ value: person.id, label: person.name })),
			]}
			{...props}
		/>
	);
}
