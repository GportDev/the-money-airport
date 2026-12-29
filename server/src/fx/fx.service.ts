import { Inject, Injectable, Logger } from "@nestjs/common";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { addDays, todayIso } from "../forecast/dates";
import { type CurrencyPair, currencyPairOf } from "./currency-pair";
import { coverageOf, saveRates, storedRates } from "./fx-rate.store";
import { FX_SOURCE, type FxSource } from "./fx-source.port";
import { MAX_RATE_AGE_DAYS, missingPeriod } from "./rate-coverage";
import { type RateSeries, rateSeries, SAME_CURRENCY } from "./rate-series";

type Period = { start: string; end: string };

/** Multiplier for a currency on a date, or at the latest rate; null when there is none. */
export type RateLookup = (currency: string, onDate?: string) => Promise<number | null>;

const CRYPTO = new Set(["BTC", "ETH", "USDT", "USDC", "XBT", "DOGE", "SOL", "XXX", "XTS"]);
/** One slow failure per pair, not one per converted day. */
const RETRY_AFTER_FAILURE_MS = 60_000;

@Injectable()
export class FxService {
	private readonly logger = new Logger(FxService.name);
	private readonly checks = new Map<string, Promise<void>>();
	private readonly failedAt = new Map<string, number>();

	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		@Inject(FX_SOURCE) private readonly source: FxSource,
	) {}

	isFiat(code: string) {
		return /^[A-Z]{3}$/.test(code) && !CRYPTO.has(code);
	}

	async convert(cents: number, from: string, to: string, onDate?: string) {
		const rate = await this.rateFor(from, to, onDate);
		return rate === null ? null : Math.round(cents * rate);
	}

	/** Multiplier from one fiat currency to another, or null when no rate is known. */
	async rateFor(from: string, to: string, onDate?: string) {
		const day = onDate ?? todayIso();
		const series = await this.series(from, to, { start: day, end: day });
		return series?.on(day)?.rate ?? null;
	}

	/**
	 * Rates for a whole period with at most one request to the source. Null when either code has no
	 * official rate.
	 */
	async series(from: string, to: string, period: Period): Promise<RateSeries | null> {
		if (!this.isFiat(from) || !this.isFiat(to)) return null;
		if (from === to) return SAME_CURRENCY;
		const { pair, isInverse } = currencyPairOf(from, to);
		const today = todayIso();
		const start = period.start > today ? today : period.start;
		const end = period.end > today ? today : period.end;
		await this.check(pair, { start, end });
		const rows = await storedRates(this.db, pair, addDays(start, -MAX_RATE_AGE_DAYS));
		return rateSeries(
			rows.map((row) => ({
				rate: isInverse ? 1 / Number(row.rate) : Number(row.rate),
				publishedOn: row.date,
			})),
			today,
		);
	}

	/**
	 * Memoised rates into one currency. A date inside `period` uses that day's rate, and no date the
	 * latest one. Null means the Money has to be left out, never counted unconverted.
	 */
	ratesInto(to: string, period: Period): RateLookup {
		const byCurrency = new Map<string, Promise<RateSeries | null>>();
		const seriesOf = (key: string, from: string, range: Period) => {
			const known = byCurrency.get(key);
			if (known) return known;
			const pending = this.series(from, to, range);
			byCurrency.set(key, pending);
			return pending;
		};
		return async (from, onDate) => {
			const today = todayIso();
			const series = onDate
				? await seriesOf(from, from, period)
				: await seriesOf(`${from}:latest`, from, { start: today, end: today });
			return series?.on(onDate ?? today)?.rate ?? null;
		};
	}

	/** Checks of one pair run one after the other, so the later ones find the rates stored. */
	private async check(pair: CurrencyPair, period: Period) {
		const key = `${pair.base}/${pair.quote}`;
		const previous = this.checks.get(key) ?? Promise.resolve();
		const current = previous.then(() => this.storeMissing(key, pair, period));
		const settled = current.catch(() => undefined);
		this.checks.set(key, settled);
		await current;
		if (this.checks.get(key) === settled) this.checks.delete(key);
	}

	private async storeMissing(key: string, pair: CurrencyPair, period: Period) {
		const now = new Date();
		const { coverage, lastRateOn } = await coverageOf(this.db, pair);
		const missing = missingPeriod(coverage, lastRateOn, period, now);
		if (!missing) return;
		const rates = await this.ask(key, pair, missing);
		if (!rates) return;
		const isUpToDate = !coverage || missing.end === todayIso();
		await saveRates(this.db, pair, rates, {
			coveredFrom: missing.start,
			checkedAt: isUpToDate ? now : coverage.checkedAt,
			isFirst: !coverage,
		});
	}

	/** Null when the source failed now or moments ago; the stored rates then have to do. */
	private async ask(key: string, pair: CurrencyPair, { start, end }: Period) {
		if (Date.now() - (this.failedAt.get(key) ?? 0) < RETRY_AFTER_FAILURE_MS) return null;
		try {
			const rates = await this.source.rates(pair, start, end);
			this.failedAt.delete(key);
			return rates;
		} catch {
			this.failedAt.set(key, Date.now());
			this.logger.warn(`Could not check exchange rates for ${key} from ${start} to ${end}`);
			return null;
		}
	}
}
