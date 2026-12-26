import type { ReactNode } from "react";
import { Segmented } from "@/components/ui/segmented";
import { Toolbar, ToolbarGroup } from "@/components/ui/toolbar";

export type BudgetFilter = "all" | "recurring";

const OPTIONS: { value: BudgetFilter; label: string }[] = [
	{ value: "all", label: "All lines" },
	{ value: "recurring", label: "Recurring" },
];

export function parseBudgetFilter(value: string | null): BudgetFilter {
	return value === "recurring" ? "recurring" : "all";
}

type Props = {
	value: BudgetFilter;
	onChange: (next: BudgetFilter) => void;
	/** Filters that only fit the current view. */
	children?: ReactNode;
};

export function BudgetFilterToolbar({ value, onChange, children }: Props) {
	return (
		<Toolbar aria-label="Budget filters">
			<ToolbarGroup>
				<Segmented aria-label="Show" value={value} options={OPTIONS} onValueChange={onChange} />
			</ToolbarGroup>
			{children}
		</Toolbar>
	);
}
