import type { ForecastMonth } from "@/types";

export type MonthGranularity = "daily" | "weekly";

/** One bar group: a day, or a fixed week (1–7, 8–14, …). Out amounts are negative. */
export type MonthChartPoint = {
	firstDate: string;
	lastDate: string;
	label: string;
	/** Bars are null when empty so the tooltip skips them. */
	inActual: number | null;
	inPlanned: number | null;
	outActual: number | null;
	outPlanned: number | null;
	/** End-of-period Operating cash. */
	balance: number;
	/** Set through today: drawn solid. */
	actualBalance: number | null;
	/** Set from the last actual point on: drawn dashed. */
	projectedBalance: number | null;
	isProjected: boolean;
	isShort: boolean;
};

const DAYS_PER_WEEK = 7;

export function parseGranularity(value: string | null): MonthGranularity {
	return value === "weekly" ? "weekly" : "daily";
}

export function monthChartPoints(
	month: ForecastMonth,
	granularity: MonthGranularity,
	today: string,
): MonthChartPoint[] {
	const flows = new Map(month.days.map((day) => [day.date, day]));
	const groups = granularity === "daily" ? month.series.map((point) => [point]) : weeks(month);
	const points = groups.map((group) => pointOf(group, flows, month.safetyBuffer, today));
	return withBalanceLines(points, today);
}

function weeks(month: ForecastMonth) {
	const groups: ForecastMonth["series"][] = [];
	for (let start = 0; start < month.series.length; start += DAYS_PER_WEEK) {
		groups.push(month.series.slice(start, start + DAYS_PER_WEEK));
	}
	return groups;
}

function pointOf(
	group: ForecastMonth["series"],
	flows: Map<string, ForecastMonth["days"][number]>,
	safetyBuffer: number,
	today: string,
): MonthChartPoint {
	const first = group[0];
	const last = group[group.length - 1];
	const sums = { inActual: 0, inPlanned: 0, outActual: 0, outPlanned: 0 };
	for (const day of group) {
		const flow = flows.get(day.date);
		if (!flow) continue;
		if (day.date > today) {
			sums.inPlanned += flow.in;
			sums.outPlanned -= flow.out;
		} else {
			sums.inActual += flow.in;
			sums.outActual -= flow.out;
		}
	}
	return {
		firstDate: first?.date ?? "",
		lastDate: last?.date ?? "",
		label: labelOf(first?.date, last?.date),
		inActual: sums.inActual || null,
		inPlanned: sums.inPlanned || null,
		outActual: sums.outActual || null,
		outPlanned: sums.outPlanned || null,
		balance: last?.value ?? 0,
		actualBalance: null,
		projectedBalance: null,
		isProjected: (first?.date ?? "") > today,
		isShort: group.some((day) => day.value < safetyBuffer),
	};
}

function labelOf(first: string | undefined, last: string | undefined) {
	const firstDay = Number(first?.slice(8, 10));
	const lastDay = Number(last?.slice(8, 10));
	return firstDay === lastDay ? String(firstDay) : `${firstDay}–${lastDay}`;
}

/** Solid through today; dashed from the last actual point so the two lines meet. */
function withBalanceLines(points: MonthChartPoint[], today: string) {
	const lastActual = points.findLastIndex((point) => point.lastDate <= today);
	return points.map((point, index) => ({
		...point,
		actualBalance: index <= lastActual ? point.balance : null,
		projectedBalance:
			index >= lastActual && points.some((entry) => entry.lastDate > today) ? point.balance : null,
	}));
}
