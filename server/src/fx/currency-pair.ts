/** `BCB` is Banco Central do Brasil (PTAX closing rate); `ECB` is the European Central Bank. */
export type RateProvider = "BCB" | "ECB";

/** The one direction a pair is asked for and stored in: `quote` units per 1 `base`. */
export type CurrencyPair = { base: string; quote: string; provider: RateProvider };

const BRL = "BRL";
const PUBLISHED_BY_BCB = new Set([
	"AUD",
	"CAD",
	"CHF",
	"DKK",
	"EUR",
	"GBP",
	"JPY",
	"NOK",
	"SEK",
	"USD",
]);

/** Reais are always the quote: BCB publishes Reais per unit, and the inverse loses digits. */
export function currencyPairOf(from: string, to: string) {
	const isInverse = from === BRL || (to !== BRL && from > to);
	const base = isInverse ? to : from;
	const quote = isInverse ? from : to;
	const provider: RateProvider = quote === BRL && PUBLISHED_BY_BCB.has(base) ? "BCB" : "ECB";
	return { pair: { base, quote, provider }, isInverse };
}
