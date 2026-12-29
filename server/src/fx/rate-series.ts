import { addDays } from "../forecast/dates";
import { MAX_RATE_AGE_DAYS } from "./rate-coverage";

/** A multiplier into another currency, and the day it was published. */
export type Quote = { rate: number; publishedOn: string };

/** Rates of one currency into another over a period. */
export type RateSeries = {
	/** The day's own rate, or the last one published before it; a future day uses the latest. */
	on(date: string): Quote | null;
};

export const SAME_CURRENCY: RateSeries = { on: (date) => ({ rate: 1, publishedOn: date }) };

/** `quotes` run oldest first. */
export function rateSeries(quotes: Quote[], today: string): RateSeries {
	return {
		on(date) {
			const day = date > today ? today : date;
			const quote = quotes[lastIndexUpTo(quotes, day)];
			return quote && quote.publishedOn >= addDays(day, -MAX_RATE_AGE_DAYS) ? quote : null;
		},
	};
}

function lastIndexUpTo(quotes: Quote[], day: string) {
	let low = 0;
	let high = quotes.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if ((quotes[middle]?.publishedOn ?? "") <= day) low = middle + 1;
		else high = middle;
	}
	return low - 1;
}
