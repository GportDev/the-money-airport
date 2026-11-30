import { Landmark, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { MissingDueDateNotice } from "@/components/forecast/missing-due-date-notice";
import { MonthChart } from "@/components/forecast/month-chart";
import { MonthKpis } from "@/components/forecast/month-kpis";
import { MonthLedger } from "@/components/forecast/month-ledger";
import { MonthShortfallCallout } from "@/components/forecast/month-shortfall-callout";
import { MonthSkeleton } from "@/components/forecast/month-skeleton";
import { RemittanceCallout } from "@/components/forecast/remittance-callout";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryError } from "@/components/ui/query-error";
import { Segmented } from "@/components/ui/segmented";
import { useAccounts } from "@/hooks/use-accounts";
import { useForecastMonth } from "@/hooks/use-forecast";
import { todayIso } from "@/lib/format";
import type { MonthGranularity } from "@/lib/month-chart";
import type { ForecastMonth, ForecastMonthLine } from "@/types";

type Props = {
	year: number;
	month: number;
	granularity: MonthGranularity;
	onGranularityChange: (granularity: MonthGranularity) => void;
	/** The Operating cash ledger to show; null is the first one. */
	currency: string | null;
	onCurrencyChange: (currency: string) => void;
	onOpenLine: (line: ForecastMonthLine) => void;
	onAddTransaction: () => void;
};

const INTERVAL_OPTIONS = [
	{ value: "daily", label: "Daily" },
	{ value: "weekly", label: "Weekly" },
] as const;

const HIGHLIGHT_MS = 1600;

export function MonthView({
	year,
	month,
	granularity,
	onGranularityChange,
	currency,
	onCurrencyChange,
	onOpenLine,
	onAddTransaction,
}: Props) {
	const forecast = useForecastMonth(year, month, currency);
	const accounts = useAccounts();
	const [highlightDate, setHighlightDate] = useState<string | null>(null);

	useEffect(() => {
		if (!highlightDate) return;
		const timer = window.setTimeout(() => setHighlightDate(null), HIGHLIGHT_MS);
		return () => window.clearTimeout(timer);
	}, [highlightDate]);

	if (forecast.isError) {
		return (
			<QueryError
				message="Could not load this month."
				isRetrying={forecast.isFetching}
				onRetry={() => void forecast.refetch()}
			/>
		);
	}
	const data = forecast.data;
	if (!data || accounts.isPending) return <MonthSkeleton />;
	const hasOperatingCash = (accounts.data ?? []).some(
		(account) => account.inCashPlan && !account.isHidden,
	);
	if (!hasOperatingCash) return <NoOperatingCash />;

	const monthKey = `${year}-${String(month).padStart(2, "0")}`;
	const monthStart = `${monthKey}-01`;
	const monthEnd = data.series.at(-1)?.date ?? monthStart;
	const today = todayIso();

	function focusDate(date: string) {
		const target = ledgerDayFor(data as ForecastMonth, date);
		if (!target) return;
		setHighlightDate(target);
		document
			.getElementById(`ledger-day-${target}`)
			?.scrollIntoView({ behavior: "smooth", block: "start" });
	}

	return (
		<div className="flex flex-col gap-4">
			{data.operatingCurrencies.length > 1 ? (
				<Segmented
					aria-label="Ledger currency"
					className="self-start"
					value={data.currency}
					options={data.operatingCurrencies.map((code) => ({ value: code, label: code }))}
					onValueChange={onCurrencyChange}
				/>
			) : null}
			<MonthKpis month={data} monthStart={monthStart} monthEnd={monthEnd} />
			<section
				aria-labelledby="month-chart-heading"
				className="rounded-xl border border-border bg-card p-5"
			>
				<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
					<h2 id="month-chart-heading" className="text-[15px] font-semibold">
						Month at a glance
					</h2>
					<Segmented
						aria-label="Chart interval"
						size="sm"
						value={granularity}
						options={INTERVAL_OPTIONS}
						onValueChange={onGranularityChange}
					/>
				</div>
				<MonthChart month={data} granularity={granularity} onSelectDate={focusDate} />
			</section>
			<MonthShortfallCallout month={data} onSelect={focusDate} />
			{data.remittance ? <RemittanceCallout month={data} remittance={data.remittance} /> : null}
			<MissingDueDateNotice cards={data.cardsMissingDueDate} />
			{data.omittedCurrencies.length > 0 ? (
				<output className="block rounded-lg bg-foreground/[0.04] px-3 py-2 text-sm text-muted-foreground">
					Left out of totals (no exchange rate into {data.baseCurrency}):{" "}
					{data.omittedCurrencies.join(", ")}.
				</output>
			) : null}
			{data.days.length === 0 ? (
				<EmptyState
					icon={Plus}
					title="Nothing in or out this month."
					description="Add a transaction, or plan this month's bills and income in the Year tab."
					action={
						<Button type="button" onClick={onAddTransaction}>
							Add a transaction
						</Button>
					}
				/>
			) : (
				<MonthLedger
					month={data}
					isCurrentMonth={monthStart <= today && today <= monthEnd}
					highlightDate={highlightDate}
					onOpenLine={onOpenLine}
					onJumpToToday={() => {
						const divider = document.getElementById("ledger-today");
						if (divider) divider.scrollIntoView({ behavior: "smooth", block: "center" });
						else focusDate(lastDayThrough(data, today));
					}}
				/>
			)}
		</div>
	);
}

/** The ledger day a chart or callout date lands on: that day, else the next one with lines. */
function ledgerDayFor(month: ForecastMonth, date: string) {
	const next = month.days.find((day) => day.date >= date);
	return (next ?? month.days.at(-1))?.date ?? null;
}

/** The last ledger day on or before `date`, so Jump to today lands on the latest past day. */
function lastDayThrough(month: ForecastMonth, date: string) {
	return month.days.findLast((day) => day.date <= date)?.date ?? date;
}

function NoOperatingCash() {
	return (
		<EmptyState
			icon={Landmark}
			title="Choose the accounts you pay bills from"
			description="Turn on In cash plan for your checking accounts to track this month's balance."
			action={
				<Button asChild>
					<Link to="/accounts">Go to Accounts</Link>
				</Button>
			}
		/>
	);
}
