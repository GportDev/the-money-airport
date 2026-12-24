import { useRef, useState } from "react";
import { CategoryPopover } from "@/components/categories/category-popover";
import { SelectField } from "@/components/ui/select-field";
import { useCategories } from "@/hooks/use-categories";
import { activeGroups } from "@/lib/categories";
import type { TransactionListItem } from "@/types";

const NEW_GROUP = "new";

type Props = {
	/** A group's id, or one of `emptyOptions`' values. */
	value: string;
	onValueChange: (value: string) => void;
	/** What to offer besides the groups, e.g. "No group". */
	emptyOptions: { value: string; label: string }[];
	/** The current group, kept in the list when it is archived. */
	current?: TransactionListItem["group"];
	id?: string;
	variant?: "outline" | "ghost";
	className?: string;
};

/** Picks the group a Transaction counts under, or creates one. */
export function GroupSelect({ value, onValueChange, emptyOptions, current, ...props }: Props) {
	const triggerRef = useRef<HTMLButtonElement>(null);
	const [isCreating, setCreating] = useState(false);
	const groups = activeGroups(useCategories().data ?? []);
	const shown = current && !groups.some((row) => row.id === current.id) ? [current] : [];
	return (
		<>
			<SelectField
				ref={triggerRef}
				aria-label="Group"
				value={value}
				options={[
					...emptyOptions,
					...[...shown, ...groups].map((row) => ({ value: row.id, label: row.name })),
					{ value: NEW_GROUP, label: "New group…" },
				]}
				onValueChange={(next) => (next === NEW_GROUP ? setCreating(true) : onValueChange(next))}
				{...props}
			/>
			{isCreating ? (
				<CategoryPopover
					anchor={triggerRef.current}
					category={null}
					defaults={{ isGroup: true }}
					onSaved={(created) => onValueChange(created.id)}
					onClose={() => setCreating(false)}
				/>
			) : null}
		</>
	);
}
