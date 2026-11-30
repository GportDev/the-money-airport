import {
	Area,
	Bar,
	CartesianGrid,
	ComposedChart,
	ReferenceDot,
	ReferenceLine,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { MonthChartTable } from "@/components/forecast/month-chart-table";
import { ChartGradient } from "@/components/ui/chart-gradient";
import { ChartLegend } from "@/components/ui/chart-legend";
import { ChartTooltip } from "@/components/ui/chart-tooltip";
import {
	ACTIVE_DOT,
	areaFill,
	BAR_CURSOR,
	BAR_RADIUS,
	CHART_AXIS,
	CHART_GRID,
	formatCompactMoney,
	TOOLTIP_PROPS,
} from "@/lib/chart";
import { shortDate } from "@/lib/forecast";
import { formatMoney, todayIso } from "@/lib/format";
import { type MonthGranularity, monthChartPoints } from "@/lib/month-chart";
import type { ForecastMonth } from "@/types";

type Props = {
	month: ForecastMonth;
	granularity: MonthGranularity;
	onSelectDate?: (date: string) => void;
};

const SERIES_NAMES: Record<string, string> = {
	inActual: "In",
	inPlanned: "In (planned)",
	outActual: "Out",
	outPlanned: "Out (planned)",
	actualBalance: "Balance",
	projectedBalance: "Projected balance",
};

/** Daily (or weekly) money in and out of Operating cash, with the balance line over it. */
export function MonthChart({ month, granularity, onSelectDate }: Props) {
	const currency = month.baseCurrency;
	const today = todayIso();
	const points = monthChartPoints(month, granularity, today);
	const todayPoint = points.find((point) => point.firstDate <= today && today <= point.lastDate);
	const labelToPoint = new Map(points.map((point) => [point.label, point]));

	return (
		<figure aria-label="Money in and out with the Operating cash balance">
			<div className="h-64">
				<ResponsiveContainer width="100%" height="100%">
					<ComposedChart
						data={points}
						stackOffset="sign"
						margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
						onClick={(state) => {
							const point = labelToPoint.get(String(state?.activeLabel ?? ""));
							if (point) onSelectDate?.(point.firstDate);
						}}
					>
						<ChartGradient token="primary" />
						<CartesianGrid {...CHART_GRID} />
						<XAxis dataKey="label" {...CHART_AXIS} interval="preserveStartEnd" minTickGap={16} />
						<YAxis
							yAxisId="flow"
							{...CHART_AXIS}
							width={56}
							tickFormatter={(value: number) => formatCompactMoney(value, currency)}
						/>
						<YAxis
							yAxisId="balance"
							orientation="right"
							{...CHART_AXIS}
							width={56}
							tickFormatter={(value: number) => formatCompactMoney(value, currency)}
						/>
						<ReferenceLine yAxisId="flow" y={0} stroke="var(--chart-grid)" />
						<ReferenceLine
							yAxisId="balance"
							y={month.safetyBuffer}
							stroke="var(--negative)"
							strokeDasharray="2 4"
						/>
						{todayPoint ? (
							<ReferenceLine
								yAxisId="flow"
								x={todayPoint.label}
								stroke="var(--muted-foreground)"
								strokeOpacity={0.5}
							/>
						) : null}
						<Tooltip
							{...TOOLTIP_PROPS}
							cursor={BAR_CURSOR}
							content={(props) => (
								<ChartTooltip
									{...props}
									names={SERIES_NAMES}
									dashedKeys={["projectedBalance"]}
									formatValue={(value) => formatMoney(value, currency)}
									formatLabel={(label) => tooltipLabel(labelToPoint.get(label))}
								/>
							)}
						/>
						<Bar
							yAxisId="flow"
							stackId="flow"
							dataKey="inActual"
							fill="var(--positive)"
							radius={BAR_RADIUS}
							isAnimationActive={false}
						/>
						<Bar
							yAxisId="flow"
							stackId="flow"
							dataKey="inPlanned"
							fill="var(--positive)"
							fillOpacity={0.35}
							radius={BAR_RADIUS}
							isAnimationActive={false}
						/>
						<Bar
							yAxisId="flow"
							stackId="flow"
							dataKey="outActual"
							fill="var(--negative)"
							fillOpacity={0.75}
							radius={BAR_RADIUS}
							isAnimationActive={false}
						/>
						<Bar
							yAxisId="flow"
							stackId="flow"
							dataKey="outPlanned"
							fill="var(--negative)"
							fillOpacity={0.3}
							radius={BAR_RADIUS}
							isAnimationActive={false}
						/>
						<Area
							yAxisId="balance"
							type="stepAfter"
							dataKey="actualBalance"
							stroke="var(--primary)"
							strokeWidth={2}
							fill={areaFill("primary")}
							activeDot={ACTIVE_DOT}
							connectNulls={false}
							isAnimationActive={false}
						/>
						<Area
							yAxisId="balance"
							type="stepAfter"
							dataKey="projectedBalance"
							stroke="var(--primary)"
							strokeWidth={2}
							strokeDasharray="4 4"
							fill="none"
							activeDot={ACTIVE_DOT}
							connectNulls={false}
							isAnimationActive={false}
						/>
						{points
							.filter((point) => point.isShort)
							.map((point) => (
								<ReferenceDot
									key={point.label}
									yAxisId="balance"
									x={point.label}
									y={point.balance}
									r={3}
									fill="var(--negative)"
									stroke="var(--card)"
								/>
							))}
					</ComposedChart>
				</ResponsiveContainer>
			</div>
			<figcaption className="mt-3">
				<ChartLegend
					items={[
						{ label: "In", swatchClassName: "bg-positive" },
						{ label: "Out", swatchClassName: "bg-negative/75" },
						{ label: "Planned", swatchClassName: "bg-foreground/20" },
						{ label: "Balance", swatchClassName: "bg-primary", shape: "line" },
						{ label: "Projected", swatchClassName: "bg-primary", shape: "dashed" },
					]}
				/>
			</figcaption>
			<MonthChartTable points={points} currency={currency} />
		</figure>
	);
}

function tooltipLabel(point: ReturnType<typeof monthChartPoints>[number] | undefined) {
	if (!point) return "";
	const range =
		point.firstDate === point.lastDate
			? shortDate(point.firstDate)
			: `${shortDate(point.firstDate)} – ${shortDate(point.lastDate)}`;
	return point.isProjected ? `${range} · Planned` : range;
}
