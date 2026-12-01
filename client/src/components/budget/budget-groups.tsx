import { BudgetGroup } from "@/components/budget/budget-group";
import { linesByCategory } from "@/lib/plan-lines";
import type { BudgetCategoryRow, BudgetMonth, PlanLineMonth } from "@/types";

type Props = {
	budget: BudgetMonth;
	lines: PlanLineMonth[];
	onOpen: (row: BudgetCategoryRow) => void;
	onOpenLine: (line: PlanLineMonth) => void;
};

/** Income, then the expense groups, each Category with its plan lines. */
export function BudgetGroups({ budget, lines, onOpen, onOpenLine }: Props) {
	const byCategory = linesByCategory(lines);
	const groupProps = {
		lines: byCategory,
		currency: budget.baseCurrency,
		onOpen,
		onOpenLine,
	};
	return (
		<>
			{budget.groups
				.filter((group) => group.key === "income")
				.map((group) => (
					<BudgetGroup key={group.key} group={group} {...groupProps} />
				))}
			<section aria-labelledby="budget-expenses-heading" className="flex flex-col gap-3">
				<h2 id="budget-expenses-heading" className="text-sm font-medium text-muted-foreground">
					Expenses
				</h2>
				{budget.groups
					.filter((group) => group.key !== "income")
					.map((group) => (
						<BudgetGroup key={group.key} group={group} {...groupProps} />
					))}
			</section>
		</>
	);
}
