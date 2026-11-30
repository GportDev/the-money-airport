import { MonthChart } from "@/components/forecast/month-chart";
import { MonthDayGroup } from "@/components/forecast/month-day-group";
import { MonthSkeleton } from "@/components/forecast/month-skeleton";
import { SummaryStat } from "@/components/forecast/summary-stat";
import { QueryError } from "@/components/ui/query-error";
import { Segmented } from "@/components/ui/segmented";
import { useForecastMonth } from "@/hooks/use-forecast";
import { shortDate } from "@/lib/forecast";
import type { MonthGranularity } from "@/lib/month-chart";

type Props = {
	year: number;
	month: number;
	granularity: MonthGranularity;
	onGranularityChange: (granularity: MonthGranularity) => void;
};

const INTERVAL_OPTIONS = [
	{ value: "daily", label: "Daily" },
	{ value: "weekly", label: "Weekly" },
] as const;

export function MonthView({ year, month, granularity, onGranularityChange }: Props) {
	const forecast = useForecastMonth(year, month);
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
	if (!data) return <MonthSkeleton />;
	const currency = data.baseCurrency;
	return (
		<div className="flex flex-col gap-4">
			<dl aria-label="Month summary" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
				<SummaryStat label="Opening" cents={data.openingBalance} currency={currency} />
				<SummaryStat
					label="Low point"
					cents={data.lowPoint.value}
					currency={currency}
					hint={`on ${shortDate(data.lowPoint.date)}`}
				/>
				<SummaryStat label="Closing" cents={data.closingBalance} currency={currency} />
			</dl>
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
				<MonthChart month={data} granularity={granularity} />
			</section>
			{data.days.length === 0 ? (
				<p className="py-6 text-center text-sm text-muted-foreground">
					Nothing planned for the rest of this month.
				</p>
			) : (
				data.days.map((day) => (
					<MonthDayGroup
						key={day.date}
						day={day}
						currency={currency}
						isShort={day.balanceAfter < data.safetyBuffer}
					/>
				))
			)}
		</div>
	);
}
