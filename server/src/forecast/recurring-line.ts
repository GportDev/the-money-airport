import type { forecastRow } from "../db/schema/forecast";
import type { Cadence } from "../recurring/recurring.types";
import { occurrencesInYear } from "../recurring/schedule";

export type LineRow = typeof forecastRow.$inferSelect;

export type RecurringLine = LineRow & {
	cadence: string;
	nextDate: string;
	merchantName: string;
	recurringAmount: number;
};

/** A plan line with a cadence is Recurring. */
export function isRecurringLine(line: LineRow): line is RecurringLine {
	return (
		line.cadence !== null &&
		line.nextDate !== null &&
		line.merchantName !== null &&
		line.recurringAmount !== null
	);
}

export function cadenceOf(line: RecurringLine) {
	// Narrowed on write by the Recurring controller's enum.
	return line.cadence as Cadence;
}

/**
 * Month (1-12) → cents an active Recurring line plans in `year`, one `amount` per scheduled
 * date. Nothing before the year the line was created.
 */
export function recurringMonthAmounts(line: RecurringLine, year: number, amount: number) {
	const amounts = new Map<number, number>();
	if (!line.isActive || year < line.createdAt.getUTCFullYear()) return amounts;
	for (const date of occurrencesInYear(line.nextDate, cadenceOf(line), year)) {
		const month = Number(date.slice(5, 7));
		amounts.set(month, (amounts.get(month) ?? 0) + amount);
	}
	return amounts;
}

/** The Recurring line whose merchant gives this line's Actuals: itself, or the one it links. */
export function recurringLinkOf(line: LineRow) {
	return line.recurringLineId ?? (isRecurringLine(line) ? line.id : null);
}
