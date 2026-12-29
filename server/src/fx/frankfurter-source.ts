import type { CurrencyPair } from "./currency-pair";
import type { FxSource, PublishedRate } from "./fx-source.port";

const API = "https://api.frankfurter.dev/v2";
const TIMEOUT_MS = 3_000;
const UNSUPPORTED_PAIR = new Set([404, 422]);

export class FrankfurterSource implements FxSource {
	async rates(pair: CurrencyPair, start: string, end: string): Promise<PublishedRate[]> {
		const query = new URLSearchParams({
			base: pair.base,
			quotes: pair.quote,
			from: start,
			to: end,
			providers: pair.provider,
		});
		const response = await fetch(`${API}/rates?${query}`, {
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (UNSUPPORTED_PAIR.has(response.status)) return [];
		if (!response.ok) throw new Error(`Rate source answered ${response.status}`);
		const body: unknown = await response.json();
		if (!Array.isArray(body)) throw new Error("Rate source answered an unknown shape");
		return body.filter(isPublishedRate).map(({ date, rate }) => ({ date, rate }));
	}
}

function isPublishedRate(row: unknown): row is PublishedRate {
	if (typeof row !== "object" || row === null || !("date" in row) || !("rate" in row)) return false;
	return typeof row.date === "string" && typeof row.rate === "number" && row.rate > 0;
}
