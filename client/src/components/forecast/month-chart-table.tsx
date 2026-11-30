import { shortDate } from "@/lib/forecast";
import { formatMoney } from "@/lib/format";
import type { MonthChartPoint } from "@/lib/month-chart";

type Props = {
	points: MonthChartPoint[];
	currency: string;
};

/** The chart's numbers for screen readers: one row per bar group. */
export function MonthChartTable({ points, currency }: Props) {
	return (
		<table className="sr-only">
			<caption>Money in, out, and balance by period</caption>
			<thead>
				<tr>
					<th scope="col">Period</th>
					<th scope="col">In</th>
					<th scope="col">Out</th>
					<th scope="col">Balance</th>
					<th scope="col">Status</th>
				</tr>
			</thead>
			<tbody>
				{points.map((point) => (
					<tr
						key={point.label}
						data-date={point.firstDate}
						data-projected={point.isProjected}
						data-short={point.isShort}
					>
						<th scope="row">
							{point.firstDate === point.lastDate
								? shortDate(point.firstDate)
								: `${shortDate(point.firstDate)} – ${shortDate(point.lastDate)}`}
						</th>
						<td>{formatMoney((point.inActual ?? 0) + (point.inPlanned ?? 0), currency)}</td>
						<td>{formatMoney(-((point.outActual ?? 0) + (point.outPlanned ?? 0)), currency)}</td>
						<td>{formatMoney(point.balance, currency)}</td>
						<td>
							{[point.isProjected ? "Planned" : null, point.isShort ? "Below Safety buffer" : null]
								.filter(Boolean)
								.join(", ")}
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}
