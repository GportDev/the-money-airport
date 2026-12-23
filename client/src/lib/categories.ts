import type { BudgetMonthGroupKey, Category } from "@/types";

/** What a new Category starts as when it is added from a Budget group. */
export function newCategoryDefaults(
	group: BudgetMonthGroupKey,
): Pick<Category, "kind" | "budgetGroup"> {
	return group === "income"
		? { kind: "income", budgetGroup: null }
		: { kind: "expense", budgetGroup: group };
}

export function deleteCategoryQuestion(name: string) {
	return `Delete ${name}? Its transactions move to Uncategorized and its budget is removed.`;
}
