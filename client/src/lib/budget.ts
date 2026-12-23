import type {
	BudgetCategoryRow,
	BudgetGroupSummary,
	BudgetMonth,
	BudgetMonthGroupKey,
} from "@/types";

export const BUDGET_GROUP_LABELS: Record<BudgetMonthGroupKey, string> = {
	income: "Income",
	fixed: "Fixed",
	flexible: "Flexible",
	non_monthly: "Non-Monthly",
};

/** Over plan means short of income, or spent past the expense plan. */
export function isOverBudget(group: BudgetMonthGroupKey, planned: number, actual: number) {
	if (group === "income") {
		return false;
	}
	return actual > planned;
}

/** Every Category in the group by name, so a row keeps its place when it gets its first plan. */
export function categoryRowsInGroup(
	month: BudgetMonth,
	group: BudgetGroupSummary,
): BudgetCategoryRow[] {
	const unplanned = month.unbudgeted.filter((row) => row.group === group.key);
	return [...group.categories, ...unplanned].sort((a, b) =>
		a.categoryName.localeCompare(b.categoryName),
	);
}

export function hasNoPlans(month: BudgetMonth) {
	return month.groups.every((group) => group.planned === 0);
}
