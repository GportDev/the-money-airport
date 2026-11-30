import { addDays } from "../forecast/dates";

const SATURDAY = 6;
const SUNDAY = 0;

/**
 * The day the User pays a card: the due date itself, or `payAheadDays` before it moved back to
 * Friday when that lands on a weekend, and never on or before the Statement's close.
 */
export function payDateFor(dueDate: string, payAheadDays: number, closeDate: string | null) {
	if (payAheadDays === 0) return dueDate;
	let date = addDays(dueDate, -payAheadDays);
	const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
	if (weekday === SATURDAY) date = addDays(date, -1);
	if (weekday === SUNDAY) date = addDays(date, -2);
	if (closeDate && date <= closeDate) return addDays(closeDate, 1);
	return date;
}
