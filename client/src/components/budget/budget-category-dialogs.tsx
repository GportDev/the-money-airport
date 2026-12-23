import { useRef } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CategoryDrawer } from "@/components/drawers/category-drawer";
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
	| { type: "create"; group: BudgetMonthGroupKey }
	| { type: "edit"; category: Category }
	| { type: "delete"; category: Category }
	| { type: "fill"; group: DatedGroup };

type Props = {
	action: BudgetCategoryAction;
	onAction: (action: BudgetCategoryAction | null) => void;
};

/** The drawer or confirm for the Category action picked in the Budget. */
export function BudgetCategoryDialogs({ action, onAction }: Props) {
	const newGroup = useRef<DatedGroup | null>(null);
	const remove = useDeleteCategory();
	const onClose = () => onAction(null);

	/** A new group with days goes straight on to the Transactions from them. */
	function onCreateClosed() {
		onAction(newGroup.current ? { type: "fill", group: newGroup.current } : null);
		newGroup.current = null;
	}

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
			<CategoryDrawer
				category={action.category}
				description={`Changes show on every month and transaction in this ${action.category.isGroup ? "group" : "category"}.`}
				onClose={onClose}
			/>
		);
	}
	return (
		<CategoryDrawer
			category={null}
			defaults={newCategoryDefaults(action.group)}
			description="It joins the Budget in the group you pick, with nothing planned yet."
			onSaved={(created) => {
				newGroup.current = isDatedGroup(created) ? created : null;
			}}
			onClose={onCreateClosed}
		/>
	);
}
