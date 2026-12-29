import type { CurrencyPair } from "./currency-pair";

export const FX_SOURCE = Symbol("FX_SOURCE");

export type PublishedRate = { date: string; rate: number };

export interface FxSource {
	/**
	 * Published rates of a pair from `start` to `end`, days without one left out. Empty when the
	 * source does not publish the pair; throws when it can't be reached.
	 */
	rates(pair: CurrencyPair, start: string, end: string): Promise<PublishedRate[]>;
}
