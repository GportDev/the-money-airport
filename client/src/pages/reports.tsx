import { useState } from "react";
import { useSearchParams } from "react-router";
import { ReportTransactionsDrawer } from "@/components/drawers/report-transactions-drawer";
import { TransactionDrawer } from "@/components/drawers/transaction-drawer";
import { HouseholdTag } from "@/components/household/household-tag";
import { PersonPicker } from "@/components/household/person-picker";
import { PageHeader } from "@/components/layout/page-header";
import { BalanceHistoryCard } from "@/components/reports/balance-history-card";
import { IncomeExpensesCard } from "@/components/reports/income-expenses-card";
import { NetCashFlowCard } from "@/components/reports/net-cash-flow-card";
import { PersonReports } from "@/components/reports/person-reports";
import { ReportRangePicker } from "@/components/reports/report-range-picker";
import { ReportsState } from "@/components/reports/reports-state";
import { SpendingByCategoryCard } from "@/components/reports/spending-by-category-card";
import { TopCategoriesCard } from "@/components/reports/top-categories-card";
import { Toolbar } from "@/components/ui/toolbar";
import { useAccounts } from "@/hooks/use-accounts";
import { usePersonView } from "@/hooks/use-person-view";
import { formatLongDate } from "@/lib/format";
import {
	monthWithinRange,
	parseReportRange,
	type ReportPreset,
	reportMonthLabel,
} from "@/lib/report-range";
import type { CategoryTotal, ReportRange, TransactionFilters } from "@/types";

type Drilldown = { title: string; description: string; filters: TransactionFilters };

function rangeLabel(range: ReportRange) {
	return `${formatLongDate(range.dateFrom)} – ${formatLongDate(range.dateTo)}`;
}

export function ReportsPage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const { preset, range } = parseReportRange(searchParams);
	const view = usePersonView();
	const scope = { ...range, person: view.person };
	const accounts = useAccounts();
	const [drilldown, setDrilldown] = useState<Drilldown | null>(null);
	const [transactionId, setTransactionId] = useState<string | null>(null);

	function selectPreset(next: ReportPreset) {
		setSearchParams((current) => {
			const params = new URLSearchParams(current);
			params.set("range", next);
			if (next === "custom") {
				params.set("from", range.dateFrom);
				params.set("to", range.dateTo);
			} else {
				params.delete("from");
				params.delete("to");
			}
			return params;
		});
	}

	function selectCustom(next: ReportRange) {
		setSearchParams((current) => {
			const params = new URLSearchParams(current);
			params.set("range", "custom");
			params.set("from", next.dateFrom);
			params.set("to", next.dateTo);
			return params;
		});
	}

	function openCategory(category: CategoryTotal) {
		setDrilldown({
			title: category.categoryName,
			description: rangeLabel(range),
			filters: { ...scope, countedInIds: [category.categoryId] },
		});
	}

	function openMonth(month: string) {
		const within = monthWithinRange(month, range);
		setDrilldown({
			title: reportMonthLabel(month),
			description: rangeLabel(within),
			filters: { ...within, person: view.person },
		});
	}

	return (
		<>
			<PageHeader title="Reports" />
			<Toolbar aria-label="Report range">
				<ReportRangePicker
					preset={preset}
					range={range}
					onPresetChange={selectPreset}
					onCustomChange={selectCustom}
				/>
				<PersonPicker view={view} />
			</Toolbar>

			<ReportsState accounts={accounts}>
				<div className="grid grid-cols-1 gap-4 desk:grid-cols-3">
					<PersonReports view={view} scope={scope}>
						<SpendingByCategoryCard scope={scope} onSelect={openCategory} />
						<IncomeExpensesCard scope={scope} onSelectMonth={openMonth} />
						<TopCategoriesCard scope={scope} onSelect={openCategory} />
						<NetCashFlowCard scope={scope} onSelectMonth={openMonth} />
					</PersonReports>
					<BalanceHistoryCard range={range} tag={view.person ? <HouseholdTag /> : null} />
				</div>
			</ReportsState>

			{transactionId ? (
				<TransactionDrawer
					key={transactionId}
					transactionId={transactionId}
					onClose={() => setTransactionId(null)}
					onOpenSimilar={setTransactionId}
				/>
			) : drilldown ? (
				<ReportTransactionsDrawer
					{...drilldown}
					onClose={() => setDrilldown(null)}
					onOpenTransaction={setTransactionId}
				/>
			) : null}
		</>
	);
}
