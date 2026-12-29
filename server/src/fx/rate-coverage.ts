import type { fxPair } from "../db/schema/fx-pair";
import { addDays } from "../forecast/dates";

/** A rate stays valid this long after it was published; covers the longest bank holidays. */
export const MAX_RATE_AGE_DAYS = 14;
const FIRST_LOAD_DAYS = 400;
const RECHECK_MS = 6 * 60 * 60 * 1000;
/** The ECB's first rates; nothing older is worth asking for. */
const EARLIEST_DAY = "1999-01-04";

type Coverage = typeof fxPair.$inferSelect;
type Period = { start: string; end: string };

/**
 * The days to ask the source for before `period` can be converted, or null when the stored rates
 * already answer it. The last checked day settles only once a later check has seen it.
 */
export function missingPeriod(
	coverage: Coverage | undefined,
	lastRateOn: string | null,
	period: Period,
	now: Date,
): Period | null {
	const today = now.toISOString().slice(0, 10);
	const firstNeeded = notBeforeEarliest(addDays(period.start, -MAX_RATE_AGE_DAYS));
	if (!coverage) {
		return { start: earlier(firstNeeded, addDays(today, -FIRST_LOAD_DAYS)), end: today };
	}
	const isMissingOlderDays = firstNeeded < coverage.coveredFrom;
	const isUnsettled = period.end >= coverage.checkedAt.toISOString().slice(0, 10);
	const isStale = isUnsettled && now.getTime() - coverage.checkedAt.getTime() > RECHECK_MS;
	if (isMissingOlderDays) {
		const start = notBeforeEarliest(addDays(firstNeeded, -FIRST_LOAD_DAYS));
		return { start, end: isStale ? today : coverage.coveredFrom };
	}
	return isStale ? { start: lastRateOn ?? coverage.coveredFrom, end: today } : null;
}

function notBeforeEarliest(day: string) {
	return day < EARLIEST_DAY ? EARLIEST_DAY : day;
}

function earlier(a: string, b: string) {
	return a < b ? a : b;
}
