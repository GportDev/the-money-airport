import { Ellipsis } from "lucide-react";
import type { BudgetCategoryAction } from "@/components/budget/budget-category-dialogs";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCategories } from "@/hooks/use-categories";
import { isDatedGroup } from "@/lib/categories";

type Props = {
	categoryId: string;
	categoryName: string;
	onAction: (action: BudgetCategoryAction) => void;
	className?: string;
};

/** Edit and Delete for the Category in a Budget row, plus filling a group from its days. */
export function BudgetCategoryMenu({ categoryId, categoryName, onAction, className }: Props) {
	const category = useCategories().data?.find((row) => row.id === categoryId);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={`Options for ${categoryName}`}
					disabled={!category}
					className={className}
				>
					<Ellipsis aria-hidden className="size-4" />
				</Button>
			</DropdownMenuTrigger>
			{category ? (
				<DropdownMenuContent align="end" className="min-w-36">
					<DropdownMenuItem onSelect={() => onAction({ type: "edit", category })}>
						Edit
					</DropdownMenuItem>
					{isDatedGroup(category) ? (
						<DropdownMenuItem onSelect={() => onAction({ type: "fill", group: category })}>
							Add transactions
						</DropdownMenuItem>
					) : null}
					{category.isUncategorized ? null : (
						<DropdownMenuItem
							className="text-negative"
							onSelect={() => onAction({ type: "delete", category })}
						>
							Delete
						</DropdownMenuItem>
					)}
				</DropdownMenuContent>
			) : null}
		</DropdownMenu>
	);
}
