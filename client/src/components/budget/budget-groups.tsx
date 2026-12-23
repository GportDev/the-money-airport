import { BudgetGroup } from "@/components/budget/budget-group";
import { categoryRowsInGroup } from "@/lib/budget";
import type { BudgetCategoryRow, BudgetGroupSummary, BudgetMonth } from "@/types";

type Props = {
	budget: BudgetMonth;
	onOpen: (row: BudgetCategoryRow) => void;
	onSavePlanned: (row: BudgetCategoryRow, cents: number) => Promise<unknown>;
};

/** Income, then the expense groups, each with all its Categories. */
export function BudgetGroups({ budget, onOpen, onSavePlanned }: Props) {
	const renderGroup = (group: BudgetGroupSummary) => (
		<BudgetGroup
			key={group.key}
			group={group}
			rows={categoryRowsInGroup(budget, group)}
			currency={budget.baseCurrency}
			onOpen={onOpen}
			onSavePlanned={onSavePlanned}
		/>
	);
	return (
		<>
			{budget.groups.filter((group) => group.key === "income").map(renderGroup)}
			<section aria-labelledby="budget-expenses-heading" className="flex flex-col gap-3">
				<h2 id="budget-expenses-heading" className="text-sm font-medium text-muted-foreground">
					Expenses
				</h2>
				{budget.groups.filter((group) => group.key !== "income").map(renderGroup)}
			</section>
		</>
	);
}
