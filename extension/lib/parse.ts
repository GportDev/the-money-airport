const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY_MS = 86_400_000;

export function clean(text: string | null | undefined) {
	return (text ?? "").replace(/\s+/g, " ").trim();
}

/** "$1,234.56" or "-$2.50" as cents. Null when the text holds no amount. */
export function cents(text: string | null | undefined): number | null {
	const match = clean(text).match(/([-−+]?)\s*\$\s*([\d,]+)(?:\.(\d{2}))?/);
	if (!match) {
		return null;
	}
	const value = Number(match[2]?.replace(/,/g, "")) * 100 + Number(match[3] ?? 0);
	return match[1] === "-" || match[1] === "−" ? -value : value;
}

/** "October 6, 2026" or "Oct 06, 2026" anywhere in the text, as an ISO date. */
export function longDate(text: string | null | undefined): string | null {
	const match = clean(text).match(/\b([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})\b/);
	return match ? isoFrom(Number(match[3]), match[1] ?? "", Number(match[2])) : null;
}

/** A date with no year, such as "Tue, Dec 2", is the last one on or before today. */
export function yearlessDate(text: string | null | undefined, today: string): string | null {
	const match = clean(text).match(/\b([A-Za-z]{3})[a-z]*\.? (\d{1,2})\b(?!, \d{4})/);
	if (!match) {
		return null;
	}
	const year = Number(today.slice(0, 4));
	const thisYear = isoFrom(year, match[1] ?? "", Number(match[2]));
	return thisYear && thisYear > today
		? isoFrom(year - 1, match[1] ?? "", Number(match[2]))
		: thisYear;
}

function isoFrom(year: number, month: string, day: number) {
	const index = MONTHS.indexOf(month.toLowerCase());
	if (index < 0) {
		return null;
	}
	return `${year}-${String(index + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function todayIso() {
	return new Date().toISOString().slice(0, 10);
}

export function daysBefore(date: string, days: number) {
	return new Date(Date.parse(date) - days * DAY_MS).toISOString().slice(0, 10);
}

/** The last 4 digits, only when the text shows exactly that many. */
export function lastFour(text: string | null | undefined): string | null {
	return clean(text).match(/(?:ending in|[*•]+)\s*(\d{4})(?!\d)/i)?.[1] ?? null;
}

/** Adds `#1`, `#2`… to repeated keys, so two identical lines stay two lines. */
export function uniqueKeys() {
	const seen = new Map<string, number>();
	return (key: string) => {
		const count = (seen.get(key) ?? 0) + 1;
		seen.set(key, count);
		return `${key}#${count}`;
	};
}
