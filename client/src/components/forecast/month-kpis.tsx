import { KpiCell, KpiStrip } from "@/components/ui/kpi-strip";
import { shortDate } from "@/lib/forecast";
import { formatMoney, todayIso } from "@/lib/format";
import type { ForecastMonth } from "@/types";

type Props = {
	month: ForecastMonth;
	monthStart: string;
	monthEnd: string;
};

/** Opening, in, out, closing, and the month's lowest Operating cash. */
export function MonthKpis({ month, monthStart, monthEnd }: Props) {
	const currency = month.baseCurrency;
	const today = todayIso();
	const spansToday = monthStart <= today && today < monthEnd;
	const { inActual, inPlanned, outActual, outPlanned } = month.totals;
	const isLowShort = month.lowPoint.value < month.safetyBuffer;
	const split = (actual: number, planned: number) =>
		spansToday
			? {
					text: `${formatMoney(actual, currency)} actual · ${formatMoney(planned, currency)} planned`,
					tone: "neutral" as const,
				}
			: undefined;

	return (
		<KpiStrip>
			<KpiCell label="Opening" value={formatMoney(month.openingBalance, currency)} />
			<KpiCell
				label="Money in"
				markerClassName="bg-positive"
				value={formatMoney(inActual + inPlanned, currency)}
				delta={split(inActual, inPlanned)}
			/>
			<KpiCell
				label="Money out"
				markerClassName="bg-negative/75"
				value={formatMoney(outActual + outPlanned, currency)}
				delta={split(outActual, outPlanned)}
			/>
			<KpiCell
				label={monthEnd > today ? "Closing (projected)" : "Closing"}
				markerClassName="bg-primary"
				value={formatMoney(month.closingBalance, currency)}
			/>
			<KpiCell
				label="Lowest"
				markerClassName={isLowShort ? "bg-negative" : undefined}
				value={formatMoney(month.lowPoint.value, currency)}
				delta={{
					text: `on ${shortDate(month.lowPoint.date)}`,
					tone: isLowShort ? "negative" : "neutral",
				}}
			/>
		</KpiStrip>
	);
}
