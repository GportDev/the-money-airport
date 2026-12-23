import type { BudgetMonthGroupKey, Category } from "@/types";

export const GROUP_DESCRIPTION =
	"Transactions in a group keep their own category, but count under the group in the Budget and Reports.";

export type DatedGroup = Category & { startsOn: string; endsOn: string };

/** Groups open to new Transactions. */
export function activeGroups(categories: Category[]) {
	return categories.filter((row) => row.isGroup && !row.isArchived);
}

export function isDatedGroup(category: Category): category is DatedGroup {
	return category.isGroup && category.startsOn !== null && category.endsOn !== null;
}

/** What a new Category starts as when it is added from a Budget group. */
export function newCategoryDefaults(
	group: BudgetMonthGroupKey,
): Pick<Category, "kind" | "budgetGroup"> {
	return group === "income"
		? { kind: "income", budgetGroup: null }
		: { kind: "expense", budgetGroup: group };
}

export function deleteCategoryQuestion({ name, isGroup }: Category) {
	return isGroup
		? `Delete ${name}? Its transactions go back to counting under their own categories and its budget is removed.`
		: `Delete ${name}? Its transactions move to Uncategorized and its budget is removed.`;
}
