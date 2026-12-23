import { useState } from "react";
import { CategoryDrawer } from "@/components/drawers/category-drawer";
import { SelectField } from "@/components/ui/select-field";
import { useCategories } from "@/hooks/use-categories";
import { activeGroups, GROUP_DESCRIPTION } from "@/lib/categories";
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
	const [isCreating, setCreating] = useState(false);
	const groups = activeGroups(useCategories().data ?? []);
	const shown = current && !groups.some((row) => row.id === current.id) ? [current] : [];
	return (
		<>
			<SelectField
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
				<CategoryDrawer
					category={null}
					defaults={{ isGroup: true }}
					description={GROUP_DESCRIPTION}
					onSaved={(created) => onValueChange(created.id)}
					onClose={() => setCreating(false)}
				/>
			) : null}
		</>
	);
}
