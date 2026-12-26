import { useState } from "react";
import {
	type BudgetCategoryAction,
	BudgetCategoryDialogs,
} from "@/components/budget/budget-category-dialogs";
import { BudgetColumnLabels } from "@/components/budget/budget-column-labels";
import { BudgetGroup } from "@/components/budget/budget-group";
import { awaitedIncomeIds, categoryRowsInGroup } from "@/lib/budget";
import type { BudgetCategoryRow, BudgetGroupSummary, BudgetMonth, PlanLineMonth } from "@/types";

type Props = {
	budget: BudgetMonth;
	lines: PlanLineMonth[];
	/** Whose actuals the rows show; missing for everyone. */
	personName?: string;
	onOpen: (row: BudgetCategoryRow) => void;
	onSavePlanned: (row: BudgetCategoryRow, cents: number) => Promise<unknown>;
};

/** Income, then the expense groups, each with all its Categories. */
export function BudgetGroups({ budget, lines, personName, onOpen, onSavePlanned }: Props) {
	const [categoryAction, setCategoryAction] = useState<BudgetCategoryAction | null>(null);
	const awaitedIds = awaitedIncomeIds(budget, lines);
	const renderGroup = (group: BudgetGroupSummary) => (
		<BudgetGroup
			key={group.key}
			group={group}
			rows={categoryRowsInGroup(budget, group)}
			awaitedIds={awaitedIds}
			currency={budget.baseCurrency}
			onOpen={onOpen}
			onSavePlanned={onSavePlanned}
			onCategoryAction={setCategoryAction}
		/>
	);
	return (
		<>
			<BudgetColumnLabels actual={personName && `${personName} received`} />
			{budget.groups.filter((group) => group.key === "income").map(renderGroup)}
			<section aria-labelledby="budget-expenses-heading" className="flex flex-col gap-3">
				<h2 id="budget-expenses-heading" className="text-sm font-medium text-muted-foreground">
					Expenses
				</h2>
				{personName ? <BudgetColumnLabels actual={`${personName} spent`} /> : null}
				{budget.groups.filter((group) => group.key !== "income").map(renderGroup)}
			</section>
			{categoryAction ? (
				<BudgetCategoryDialogs action={categoryAction} onAction={setCategoryAction} />
			) : null}
		</>
	);
}
