import { useRef, useState } from "react";
import { toast } from "sonner";
import { CategoryPopover } from "@/components/categories/category-popover";
import { CategoryCombobox } from "@/components/transactions/category-combobox";
import { useUpdateTransaction } from "@/hooks/use-transactions";
import { cn } from "@/lib/cn";
import type { TransactionListItem } from "@/types";

/**
 * Inline Category picker for a transaction row. Picking a Category saves it straight away
 * (and locks it, so sync never overwrites the choice); the row shows the new one at once and
 * goes back if the save fails. Typing a name that does not exist offers to create it.
 */
export function CategorySelect({
	transactionId,
	category,
	label,
	className,
	onSaved,
}: {
	transactionId: string;
	category: TransactionListItem["category"];
	label: string;
	className?: string;
	onSaved?: () => void;
}) {
	const update = useUpdateTransaction();
	const triggerRef = useRef<HTMLButtonElement>(null);
	const saved = category?.id ?? null;
	const [value, setValue] = useState<string | null>(saved);
	const [newCategoryName, setNewCategoryName] = useState<string | null>(null);
	// Follow the server when the row is refetched with a different Category.
	const [lastSaved, setLastSaved] = useState(saved);
	if (saved !== lastSaved) {
		setLastSaved(saved);
		setValue(saved);
	}

	function saveCategory(next: string) {
		const previous = value;
		setValue(next);
		update.mutate(
			{ id: transactionId, categoryId: next },
			{
				onSuccess: onSaved,
				onError: (error) => {
					setValue(previous);
					toast.error(error.message || "Could not change the Category");
				},
			},
		);
	}

	return (
		<>
			<CategoryCombobox
				ref={triggerRef}
				aria-label={label}
				value={value}
				fallback={category}
				onValueChange={saveCategory}
				onCreate={setNewCategoryName}
				className={cn(
					"max-w-full rounded-lg px-1.5 py-1 transition-colors hover:bg-foreground/5 data-[popup-open]:bg-foreground/5",
					className,
				)}
			/>
			{newCategoryName !== null ? (
				<CategoryPopover
					anchor={triggerRef.current}
					category={null}
					defaults={{ name: newCategoryName }}
					description="The transaction moves to it once it is created."
					onSaved={(created) => saveCategory(created.id)}
					onClose={() => setNewCategoryName(null)}
				/>
			) : null}
		</>
	);
}
