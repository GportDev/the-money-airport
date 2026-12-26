import { ChevronDown, Plus } from "lucide-react";
import { BudgetAmounts } from "@/components/budget/budget-amounts";
import type { BudgetCategoryAction } from "@/components/budget/budget-category-dialogs";
import { BudgetCategoryRow } from "@/components/budget/budget-category-row";
import { Amount } from "@/components/ui/amount";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BUDGET_GROUP_LABELS } from "@/lib/budget";
import { formatMoney } from "@/lib/format";
import type { BudgetGroupSummary, BudgetCategoryRow as Row } from "@/types";

type Props = {
	group: BudgetGroupSummary;
	/** Every Category in the group, planned or not. */
	rows: Row[];
	awaitedIds: Set<string>;
	currency: string;
	onOpen: (row: Row) => void;
	onSavePlanned: (row: Row, cents: number) => Promise<unknown>;
	onCategoryAction: (action: BudgetCategoryAction) => void;
};

/** Collapsible group: header rolls up the group, rows are its Categories. */
export function BudgetGroup({
	group,
	rows,
	awaitedIds,
	currency,
	onOpen,
	onSavePlanned,
	onCategoryAction,
}: Props) {
	const label = BUDGET_GROUP_LABELS[group.key];
	const isAwaited = rows.every((row) => row.remaining >= 0 || awaitedIds.has(row.categoryId));
	return (
		<Collapsible defaultOpen asChild>
			<section aria-label={label} className="rounded-xl border border-border bg-card">
				<div className="row-hover">
					<CollapsibleTrigger className="group flex w-full flex-col gap-2 px-3 py-3 text-left sm:flex-row sm:items-center sm:gap-4 sm:pr-12">
						<span className="flex flex-1 items-center gap-2 text-sm font-medium">
							<ChevronDown
								aria-hidden
								className="size-4 transition-transform group-data-[state=closed]:-rotate-90"
							/>
							{label}
						</span>
						<BudgetAmounts
							planned={<Amount>{formatMoney(group.planned, currency)}</Amount>}
							actual={group.actual}
							personActual={group.personActual}
							remaining={group.remaining}
							isAwaited={isAwaited}
							currency={currency}
							className="font-medium"
						/>
					</CollapsibleTrigger>
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								variant="ghost"
								size="icon-sm"
								aria-label={`Add category to ${label}`}
								className="absolute top-2 right-2.5 text-muted-foreground hover:text-foreground"
								onClick={(event) =>
									onCategoryAction({
										type: "create",
										group: group.key,
										anchor: event.currentTarget,
									})
								}
							>
								<Plus aria-hidden className="size-4" />
							</Button>
						</TooltipTrigger>
						<TooltipContent>Add category or group</TooltipContent>
					</Tooltip>
				</div>
				<CollapsibleContent>
					{rows.length > 0 ? (
						<ul className="divide-y divide-border border-t border-border">
							{rows.map((row) => (
								<BudgetCategoryRow
									key={row.categoryId}
									row={row}
									isAwaited={awaitedIds.has(row.categoryId)}
									currency={currency}
									onOpen={onOpen}
									onSavePlanned={onSavePlanned}
									onCategoryAction={onCategoryAction}
								/>
							))}
						</ul>
					) : (
						<p className="border-t border-border px-3 py-3 text-sm text-muted-foreground">
							No categories in this group.
						</p>
					)}
				</CollapsibleContent>
			</section>
		</Collapsible>
	);
}
