import { toast } from "sonner";
import { CategoryPopover } from "@/components/categories/category-popover";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { GroupTransactionsDrawer } from "@/components/drawers/group-transactions-drawer";
import { useDeleteCategory } from "@/hooks/use-categories";
import {
	type DatedGroup,
	deleteCategoryQuestion,
	isDatedGroup,
	newCategoryDefaults,
} from "@/lib/categories";
import type { BudgetMonthGroupKey, Category } from "@/types";

export type BudgetCategoryAction =
	| { type: "create"; group: BudgetMonthGroupKey; anchor: HTMLElement }
	| { type: "edit"; category: Category; anchor: HTMLElement | null }
	| { type: "delete"; category: Category }
	| { type: "fill"; group: DatedGroup };

type Props = {
	action: BudgetCategoryAction;
	onAction: (action: BudgetCategoryAction | null) => void;
};

/** The form, drawer, or confirm for the Category action picked in the Budget. */
export function BudgetCategoryDialogs({ action, onAction }: Props) {
	const remove = useDeleteCategory();
	const onClose = () => onAction(null);

	async function onDelete(category: Category) {
		onClose();
		try {
			await remove.mutateAsync(category.id);
			toast.success(`${category.name} deleted`);
		} catch (_error) {
			toast.error(`Could not delete ${category.name}`);
		}
	}

	if (action.type === "delete") {
		return (
			<ConfirmDialog
				title={deleteCategoryQuestion(action.category)}
				onCancel={onClose}
				onConfirm={() => void onDelete(action.category)}
			/>
		);
	}
	if (action.type === "fill") {
		return <GroupTransactionsDrawer group={action.group} onClose={onClose} />;
	}
	if (action.type === "edit") {
		return (
			<CategoryPopover
				anchor={action.anchor}
				align="end"
				category={action.category}
				onClose={onClose}
			/>
		);
	}
	return (
		<CategoryPopover
			anchor={action.anchor}
			align="end"
			category={null}
			defaults={newCategoryDefaults(action.group)}
			onSaved={(created) => {
				// A new group with days goes straight on to the Transactions from them.
				if (isDatedGroup(created)) onAction({ type: "fill", group: created });
			}}
			onClose={onClose}
		/>
	);
}
