import { Ellipsis } from "lucide-react";
import { useRef } from "react";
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
	const triggerRef = useRef<HTMLButtonElement>(null);
	const chosen = useRef<BudgetCategoryAction | null>(null);

	/** Waits for the menu to be gone: its focus return would dismiss a popover opened sooner. */
	function onMenuClosed(event: Event) {
		if (!chosen.current) return;
		event.preventDefault();
		onAction(chosen.current);
		chosen.current = null;
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					ref={triggerRef}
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
				<DropdownMenuContent align="end" className="min-w-36" onCloseAutoFocus={onMenuClosed}>
					<DropdownMenuItem
						onSelect={() => {
							chosen.current = { type: "edit", category, anchor: triggerRef.current };
						}}
					>
						Edit
					</DropdownMenuItem>
					{isDatedGroup(category) ? (
						<DropdownMenuItem
							onSelect={() => {
								chosen.current = { type: "fill", group: category };
							}}
						>
							Add transactions
						</DropdownMenuItem>
					) : null}
					{category.isUncategorized ? null : (
						<DropdownMenuItem
							className="text-negative"
							onSelect={() => {
								chosen.current = { type: "delete", category };
							}}
						>
							Delete
						</DropdownMenuItem>
					)}
				</DropdownMenuContent>
			) : null}
		</DropdownMenu>
	);
}
