import { Plus } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { BudgetColumnLabels } from "@/components/budget/budget-column-labels";
import { BudgetFilterToolbar, parseBudgetFilter } from "@/components/budget/budget-filter";
import { BudgetGroups } from "@/components/budget/budget-groups";
import { BudgetSettingsMenu } from "@/components/budget/budget-settings-menu";
import { BudgetSkeleton } from "@/components/budget/budget-skeleton";
import { DetectedBanner } from "@/components/budget/detected-banner";
import { NoBudgetPlans } from "@/components/budget/no-budget-plans";
import { RecurringLines } from "@/components/budget/recurring-lines";
import { UnbudgetedList } from "@/components/budget/unbudgeted-list";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AddPlanLineDrawer } from "@/components/drawers/add-plan-line-drawer";
import { BudgetCategoryDrawer } from "@/components/drawers/budget-category-drawer";
import { PlanLineDrawer } from "@/components/drawers/plan-line-drawer";
import { MonthNavigator } from "@/components/layout/month-navigator";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { QueryError } from "@/components/ui/query-error";
import { useBudgetLines, useBudgetMonth, useCopyPreviousBudget } from "@/hooks/use-budgets";
import { useUpdateSettings } from "@/hooks/use-dashboard";
import { useRecurringCandidates } from "@/hooks/use-recurring";
import { useSettings } from "@/hooks/use-settings";
import { hasNoPlans } from "@/lib/budget";
import { monthLabel, monthStart, parseMonth, shiftMonth } from "@/lib/month";
import type { BudgetCategoryRow } from "@/types";

/** Closed, open with an optional Category picked, or open for a new line. */
type AddLineState = { categoryId: string | null } | null;

export function BudgetPage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const { year, month } = parseMonth(searchParams.get("month"));
	const isUnbudgetedShown = searchParams.get("unbudgeted") === "show";
	const filter = parseBudgetFilter(searchParams.get("filter"));
	const budget = useBudgetMonth(year, month);
	const lines = useBudgetLines(year, month);
	const settings = useSettings();
	const updateSettings = useUpdateSettings();
	const copyPrevious = useCopyPreviousBudget();
	const [openRow, setOpenRow] = useState<BudgetCategoryRow | null>(null);
	const [openLineId, setOpenLineId] = useState<string | null>(null);
	const [addLine, setAddLine] = useState<AddLineState>(null);
	const [isCopyConfirmOpen, setCopyConfirmOpen] = useState(false);

	const [previousYear, previousMonth] = shiftMonth(year, month, -1).split("-").map(Number);
	const previousName = monthLabel(previousYear ?? year, previousMonth ?? month, "month");
	const data = budget.data;
	const currency = data?.baseCurrency ?? "USD";
	const monthLines = lines.data ?? [];
	const openLine = monthLines.find((line) => line.lineId === openLineId);

	function patchParams(mutate: (next: URLSearchParams) => void) {
		setSearchParams((current) => {
			const next = new URLSearchParams(current);
			mutate(next);
			return next;
		});
	}

	async function onCopyPrevious() {
		setCopyConfirmOpen(false);
		try {
			const created = await copyPrevious.mutateAsync(monthStart(year, month));
			if (created.length === 0) {
				toast.info(`Nothing to copy from ${previousName}`);
				return;
			}
			toast.success(
				`Copied ${created.length} plan${created.length === 1 ? "" : "s"} from ${previousName}`,
			);
		} catch (_error) {
			toast.error("Could not copy plans");
		}
	}

	async function onCopyForwardChange(next: boolean) {
		try {
			await updateSettings.mutateAsync({ budgetCopyForward: next });
			toast.success(next ? "Copy forward on" : "Copy forward off");
		} catch (_error) {
			toast.error("Could not update copy forward");
		}
	}

	return (
		<>
			<PageHeader title="Budget">
				<MonthNavigator
					year={year}
					month={month}
					onShift={(delta) =>
						patchParams((next) => next.set("month", shiftMonth(year, month, delta)))
					}
				/>
				<Button type="button" onClick={() => setAddLine({ categoryId: null })}>
					<Plus aria-hidden className="size-4" />
					Add line
				</Button>
				<BudgetSettingsMenu
					isCopyForward={settings.data?.budgetCopyForward ?? false}
					onCopyPrevious={() => setCopyConfirmOpen(true)}
					onCopyForwardChange={(next) => void onCopyForwardChange(next)}
				/>
			</PageHeader>
			<BudgetFilterToolbar
				value={filter}
				onChange={(next) =>
					patchParams((params) => {
						if (next === "recurring") params.set("filter", "recurring");
						else params.delete("filter");
					})
				}
			/>

			{budget.isError ? (
				<QueryError
					className="mb-4"
					message="Could not load the budget."
					isRetrying={budget.isFetching}
					onRetry={() => void budget.refetch()}
				/>
			) : null}
			{data && data.omittedCurrencies.length > 0 ? (
				<output className="mb-4 block rounded-md border border-border bg-muted px-3 py-2 text-sm">
					Left out of actuals (no exchange rate into {currency}):{" "}
					{data.omittedCurrencies.join(", ")}.
				</output>
			) : null}

			{data && filter === "recurring" ? (
				<div className="flex flex-col gap-4">
					<RecurringSuggestions />
					<RecurringLines
						lines={monthLines}
						currency={currency}
						onOpen={(line) => setOpenLineId(line.lineId)}
						onAdd={() => setAddLine({ categoryId: null })}
					/>
				</div>
			) : data ? (
				<div className="flex flex-col gap-4">
					{hasNoPlans(data) ? (
						<NoBudgetPlans
							monthName={monthLabel(year, month, "month")}
							previousName={previousName}
							onCopyPrevious={() => setCopyConfirmOpen(true)}
						/>
					) : null}
					<BudgetColumnLabels />
					<BudgetGroups
						budget={data}
						lines={monthLines}
						onOpen={setOpenRow}
						onOpenLine={(line) => setOpenLineId(line.lineId)}
					/>
					<Button
						variant="outline"
						type="button"
						aria-pressed={isUnbudgetedShown}
						className="self-start"
						onClick={() =>
							patchParams((next) => {
								if (isUnbudgetedShown) next.delete("unbudgeted");
								else next.set("unbudgeted", "show");
							})
						}
					>
						{isUnbudgetedShown ? "Hide unbudgeted" : "Show unbudgeted"}
					</Button>
					{isUnbudgetedShown ? (
						<UnbudgetedList rows={data.unbudgeted} currency={currency} onOpen={setOpenRow} />
					) : null}
				</div>
			) : budget.isPending ? (
				<BudgetSkeleton />
			) : null}

			{openLine ? (
				<PlanLineDrawer
					key={openLine.lineId}
					line={openLine}
					year={year}
					month={month}
					monthName={monthLabel(year, month)}
					currency={currency}
					onClose={() => setOpenLineId(null)}
				/>
			) : null}
			{addLine ? (
				<AddPlanLineDrawer
					year={year}
					month={month}
					monthName={monthLabel(year, month)}
					categoryId={addLine.categoryId}
					onClose={() => setAddLine(null)}
				/>
			) : null}
			{openRow ? (
				<BudgetCategoryDrawer
					key={openRow.categoryId}
					row={openRow}
					month={monthStart(year, month)}
					monthName={monthLabel(year, month)}
					currency={currency}
					onClose={() => setOpenRow(null)}
					onAddLine={() => {
						setOpenRow(null);
						setAddLine({ categoryId: openRow.categoryId });
					}}
				/>
			) : null}
			{isCopyConfirmOpen ? (
				<ConfirmDialog
					title={`Copy ${previousName} plans into ${monthLabel(year, month)}? Existing plans stay.`}
					confirmLabel="Copy"
					onCancel={() => setCopyConfirmOpen(false)}
					onConfirm={() => void onCopyPrevious()}
				/>
			) : null}
		</>
	);
}

/** Recurring charges found in history that no line tracks yet. */
function RecurringSuggestions() {
	const candidates = useRecurringCandidates();
	return <DetectedBanner candidates={candidates.data ?? []} />;
}
