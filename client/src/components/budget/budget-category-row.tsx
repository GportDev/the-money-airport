import { BudgetAmounts } from "@/components/budget/budget-amounts";
import type { BudgetCategoryAction } from "@/components/budget/budget-category-dialogs";
import { BudgetCategoryMenu } from "@/components/budget/budget-category-menu";
import { BudgetProgress } from "@/components/budget/budget-progress";
import { PlannedField } from "@/components/budget/planned-field";
import { CategoryIcon } from "@/components/transactions/category-icon";
import { isOverBudget } from "@/lib/budget";
import type { BudgetCategoryRow as Row } from "@/types";

type Props = {
	row: Row;
	/** Income short of plan that can still arrive this month. */
	isAwaited: boolean;
	currency: string;
	onOpen: (row: Row) => void;
	onSavePlanned: (row: Row, cents: number) => Promise<unknown>;
	onCategoryAction: (action: BudgetCategoryAction) => void;
};

/** One Category: its planned amount edits in place; the rest of the row opens its Transactions. */
export function BudgetCategoryRow({
	row,
	isAwaited,
	currency,
	onOpen,
	onSavePlanned,
	onCategoryAction,
}: Props) {
	return (
		<li className="group/row flex flex-col gap-2 px-3 py-3 row-hover sm:flex-row sm:items-center sm:gap-4 sm:pr-12">
			<button
				type="button"
				className="flex min-w-0 flex-1 max-sm:pr-9 items-center gap-3 text-left outline-none after:absolute after:inset-x-1 after:inset-y-0.5 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-ring"
				onClick={() => onOpen(row)}
			>
				<CategoryIcon icon={row.categoryIcon} />
				<span className="w-32 truncate text-sm">{row.categoryName}</span>
				<BudgetProgress
					label={`${row.categoryName} budget used`}
					planned={row.planned}
					actual={row.actual}
					isOver={isOverBudget(row.group, row.planned, row.actual)}
					className="h-1.5 flex-1"
				/>
			</button>
			<BudgetAmounts
				planned={
					<PlannedField
						label={`${row.categoryName} planned`}
						planned={row.planned}
						currency={currency}
						onSave={(cents) => onSavePlanned(row, cents)}
					/>
				}
				actual={row.actual}
				personActual={row.personActual}
				remaining={row.remaining}
				isAwaited={isAwaited}
				currency={currency}
			/>
			<BudgetCategoryMenu
				categoryId={row.categoryId}
				categoryName={row.categoryName}
				onAction={onCategoryAction}
				className="row-action absolute top-2 right-2.5 z-10 text-muted-foreground hover:text-foreground data-[state=open]:opacity-100"
			/>
		</li>
	);
}
