import { toast } from "sonner";
import { CategoryCombobox } from "@/components/transactions/category-combobox";
import { Amount } from "@/components/ui/amount";
import { useOptimisticValue } from "@/hooks/use-optimistic-value";
import { useSetRetailItemCategory } from "@/hooks/use-retail";
import { errorText } from "@/lib/error-text";
import { formatMoney } from "@/lib/format";
import type { ItemCategorySource, RetailItem } from "@/types";

const SOURCE_LABELS: Record<ItemCategorySource, string> = {
	user: "You",
	department: "Department",
	ai: "AI",
};

type Props = { item: RetailItem; currency: string };

/** An item with the Category it counts under, saved as soon as another one is picked. */
export function OrderItemRow({ item, currency }: Props) {
	const save = useSetRetailItemCategory();
	const { value, setValue, revert } = useOptimisticValue(item.category?.id ?? null);

	function onPick(categoryId: string) {
		setValue(categoryId);
		save.mutate(
			{ id: item.id, categoryId },
			{
				onError: (error) => {
					revert();
					toast.error(errorText(error, "Could not save the Category"));
				},
			},
		);
	}

	const isPickedNow = value !== (item.category?.id ?? null);
	const source = isPickedNow ? "user" : item.categorySource;
	return (
		<li className="flex flex-col gap-1 py-2 text-sm">
			<div className="flex items-start justify-between gap-3">
				<span className="min-w-0">
					{item.title}
					{item.quantity > 1 ? (
						<span className="text-muted-foreground"> × {item.quantity}</span>
					) : null}
				</span>
				<Amount className="shrink-0">{formatMoney(item.price, currency)}</Amount>
			</div>
			<div className="flex items-center gap-2 text-xs">
				<CategoryCombobox
					aria-label={`Category for ${item.title}`}
					value={value}
					fallback={item.category}
					onValueChange={onPick}
					className="-ml-2 rounded-md px-2 py-1 hover:bg-foreground/5"
				/>
				{value === null ? (
					<span className="text-warning">Pick a Category</span>
				) : source ? (
					<span className="text-muted-foreground">{SOURCE_LABELS[source]}</span>
				) : null}
			</div>
		</li>
	);
}
