import type { Quote } from "./rate-series";

/** Money in another currency as the User's Base currency sees it. */
export type BaseValue = {
	baseCurrency: string;
	/** Null when there is no rate into Base. */
	converted: {
		amount: number;
		/** Units of the native currency per 1 Base. */
		rate: number;
		publishedOn: string;
	} | null;
};

/** Null for Money already in Base, which needs no second number. */
export function baseValueOf(
	money: { amount: number; currency: string },
	baseCurrency: string,
	quote: Quote | null,
): BaseValue | null {
	if (money.currency === baseCurrency) return null;
	if (!quote) return { baseCurrency, converted: null };
	return {
		baseCurrency,
		converted: {
			amount: Math.round(money.amount * quote.rate),
			rate: 1 / quote.rate,
			publishedOn: quote.publishedOn,
		},
	};
}
