import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CategoryDrawer } from "@/components/drawers/category-drawer";
import { useDeleteCategory } from "@/hooks/use-categories";
import { deleteCategoryQuestion, newCategoryDefaults } from "@/lib/categories";
import type { BudgetMonthGroupKey, Category } from "@/types";

export type BudgetCategoryAction =
	| { type: "create"; group: BudgetMonthGroupKey }
	| { type: "edit"; category: Category }
	| { type: "delete"; category: Category };

type Props = {
	action: BudgetCategoryAction;
	onClose: () => void;
};

/** The drawer or confirm for the Category action picked in the Budget. */
export function BudgetCategoryDialogs({ action, onClose }: Props) {
	const remove = useDeleteCategory();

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
				title={deleteCategoryQuestion(action.category.name)}
				onCancel={onClose}
				onConfirm={() => void onDelete(action.category)}
			/>
		);
	}
	if (action.type === "edit") {
		return (
			<CategoryDrawer
				category={action.category}
				description="Changes show on every month and transaction in this category."
				onClose={onClose}
			/>
		);
	}
	return (
		<CategoryDrawer
			category={null}
			defaults={newCategoryDefaults(action.group)}
			description="It joins the Budget in the group you pick, with nothing planned yet."
			onClose={onClose}
		/>
	);
}
