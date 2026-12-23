import { todayIso } from "@/lib/format";
import type {
	BudgetCategoryRow,
	BudgetGroupSummary,
	BudgetMonth,
	BudgetMonthGroupKey,
	PlanLineMonth,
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

/**
 * Income Categories whose shortfall is normal so far, not a problem yet: the month has not
 * ended and none of their lines is Late.
 */
export function awaitedIncomeIds(month: BudgetMonth, lines: PlanLineMonth[]): Set<string> {
	const hasMonthEnded = month.month < todayIso().slice(0, 7);
	const income = month.groups.find((group) => group.key === "income");
	if (hasMonthEnded || !income) {
		return new Set();
	}
	const lateIds = new Set(
		lines.filter((line) => line.status === "late").map((line) => line.categoryId),
	);
	return new Set(income.categories.map((row) => row.categoryId).filter((id) => !lateIds.has(id)));
}

export function hasNoPlans(month: BudgetMonth) {
	return month.groups.every((group) => group.planned === 0);
}
