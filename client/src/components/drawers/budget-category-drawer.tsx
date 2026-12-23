import { toast } from "sonner";
import { CategoryLines } from "@/components/budget/category-lines";
import { CategoryIcon } from "@/components/transactions/category-icon";
import { Amount } from "@/components/ui/amount";
import { Button } from "@/components/ui/button";
import { InlineText } from "@/components/ui/inline-text";
import { PropertyList, PropertyRow } from "@/components/ui/property-list";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
	useSheetClose,
} from "@/components/ui/sheet";
import { useDeleteBudget, useSaveBudget } from "@/hooks/use-budgets";
import { centsToMajorUnits, formatMoney, majorUnitsToCents } from "@/lib/format";
import type { BudgetCategoryRow, PlanLineMonth } from "@/types";

type Props = {
	row: BudgetCategoryRow;
	/** The Category's plan lines this month. */
	lines: PlanLineMonth[];
	/** First day of the month, YYYY-MM-DD. */
	month: string;
	monthName: string;
	currency: string;
	onClose: () => void;
	onAddLine: () => void;
	onOpenLine: (line: PlanLineMonth) => void;
};

/** One Category's plan for the month: its planned amount, which saves on change, and its lines. */
export function BudgetCategoryDrawer({
	row,
	lines,
	month,
	monthName,
	currency,
	onClose,
	onAddLine,
	onOpenLine,
}: Props) {
	const { sheet, close } = useSheetClose(onClose);
	const save = useSaveBudget();
	const remove = useDeleteBudget();

	function savePlanned(value: string) {
		const amount = majorUnitsToCents(value);
		if (!Number.isFinite(amount) || amount < 0) {
			throw new Error("Enter a planned amount of 0 or more.");
		}
		return save.mutateAsync({ categoryId: row.categoryId, month, amount });
	}

	async function onRemove() {
		if (!row.id) return;
		try {
			await remove.mutateAsync(row.id);
			toast.success("Plan removed");
			close();
		} catch (_error) {
			toast.error("Could not remove plan");
		}
	}

	return (
		<Sheet open={sheet.open} onOpenChange={sheet.onOpenChange}>
			<SheetContent className="overflow-y-auto">
				<SheetHeader className="pr-12">
					<SheetTitle className="flex items-center gap-2 text-xl tracking-tight">
						<CategoryIcon icon={row.categoryIcon} color={row.categoryColor} />
						{row.categoryName}
					</SheetTitle>
					<SheetDescription>Planned amount for {monthName}.</SheetDescription>
				</SheetHeader>
				<PropertyList className="mx-4">
					<PropertyRow label="Planned">
						<InlineText
							aria-label="Planned"
							inputMode="decimal"
							placeholder="0.00"
							value={row.id || row.planned > 0 ? centsToMajorUnits(row.planned) : ""}
							onCommit={savePlanned}
							className="amount -ml-2"
						/>
					</PropertyRow>
					<PropertyRow label={row.group === "income" ? "Received" : "Spent"}>
						<Amount>{formatMoney(row.actual, currency)}</Amount>
					</PropertyRow>
				</PropertyList>
				<CategoryLines
					categoryName={row.categoryName}
					lines={lines}
					currency={currency}
					onOpen={onOpenLine}
				/>
				<SheetFooter>
					<Button variant="outline" type="button" onClick={onAddLine}>
						Add line to {row.categoryName}
					</Button>
					{row.id ? (
						<Button
							variant="danger-outline"
							type="button"
							disabled={remove.isPending}
							onClick={() => void onRemove()}
						>
							{remove.isPending ? "Removing…" : "Remove plan"}
						</Button>
					) : null}
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}
