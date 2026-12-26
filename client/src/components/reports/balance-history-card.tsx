import { type ReactNode, useMemo } from "react";
import {
	CartesianGrid,
	Line,
	LineChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { ReportCard } from "@/components/reports/report-card";
import { ChartTooltip } from "@/components/ui/chart-tooltip";
import { useBalanceHistory } from "@/hooks/use-reports";
import {
	CHART_AXIS,
	CHART_GRID,
	formatCompactMoney,
	LINE_CURSOR,
	seriesColor,
	TOOLTIP_PROPS,
} from "@/lib/chart";
import { formatLongDate, formatMoney } from "@/lib/format";
import { reportStatus } from "@/lib/report-status";
import type { BalanceHistoryReport, ReportRange } from "@/types";

type Row = { date: string } & Record<string, number | string>;

/** One row per day with a column per BankAccount, the shape a multi-line chart reads. */
function byDate(points: BalanceHistoryReport["points"]) {
	const rows = new Map<string, Row>();
	for (const point of points) {
		const row = rows.get(point.date) ?? { date: point.date };
		row[point.accountId] = point.balance;
		rows.set(point.date, row);
	}
	return [...rows.values()];
}

function shortDate(isoDate: string) {
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	}).format(new Date(`${isoDate}T00:00:00Z`));
}

type Props = { range: ReportRange; tag?: ReactNode };

export function BalanceHistoryCard({ range, tag }: Props) {
	const history = useBalanceHistory(range);
	const rows = useMemo(() => byDate(history.data?.points ?? []), [history.data]);
	const accounts = history.data?.accounts ?? [];
	const currency = history.data?.baseCurrency ?? "USD";
	const names = new Map(accounts.map((row) => [row.accountId, row.name]));
	return (
		<ReportCard
			onRetry={() => void history.refetch()}
			title="Account balances over time"
			tag={tag}
			info="End-of-day balance of each account across the range."
			status={reportStatus(history, (data) => data.points.length === 0)}
			omittedCurrencies={history.data?.omittedCurrencies}
			emptyMessage="No balance history in this range."
			className="desk:col-span-full"
		>
			<figure aria-label="Account balances over time">
				<div className="h-64">
					<ResponsiveContainer width="100%" height="100%">
						<LineChart data={rows} margin={{ top: 8, right: 16, left: 0 }}>
							<CartesianGrid {...CHART_GRID} />
							<XAxis
								dataKey="date"
								{...CHART_AXIS}
								minTickGap={24}
								tickFormatter={(value: string) => shortDate(value)}
							/>
							<YAxis
								{...CHART_AXIS}
								width={56}
								tickFormatter={(value: number) => formatCompactMoney(value, currency)}
							/>
							<Tooltip
								{...TOOLTIP_PROPS}
								cursor={LINE_CURSOR}
								content={(props) => (
									<ChartTooltip
										{...props}
										names={Object.fromEntries(names)}
										formatValue={(value) => formatMoney(value, currency)}
										formatLabel={formatLongDate}
									/>
								)}
							/>
							{accounts.map((account, index) => (
								<Line
									key={account.accountId}
									type="stepAfter"
									dataKey={account.accountId}
									stroke={seriesColor(index)}
									strokeWidth={1.5}
									dot={false}
									connectNulls={false}
									isAnimationActive={false}
								/>
							))}
						</LineChart>
					</ResponsiveContainer>
				</div>
				<figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
					{accounts.map((account, index) => (
						<span key={account.accountId} className="flex items-center gap-1">
							<span
								aria-hidden
								className="h-0.5 w-3"
								// Series ink is picked per line, so it cannot be a static class.
								style={{ backgroundColor: seriesColor(index) }}
							/>
							{account.name}
							{account.isAsset ? "" : " (owed)"}
						</span>
					))}
				</figcaption>
			</figure>
		</ReportCard>
	);
}
