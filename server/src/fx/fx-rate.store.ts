import { and, asc, eq, gte, max, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { fxPair } from "../db/schema/fx-pair";
import { fxRate } from "../db/schema/fx-rate";
import type { CurrencyPair } from "./currency-pair";
import type { PublishedRate } from "./fx-source.port";

export async function coverageOf(db: PostgresJsDatabase, pair: CurrencyPair) {
	const [[coverage], [last]] = await Promise.all([
		db.select().from(fxPair).where(isPair(pair)).limit(1),
		db
			.select({ date: max(fxRate.date) })
			.from(fxRate)
			.where(isRateOf(pair)),
	]);
	return { coverage, lastRateOn: last?.date ?? null };
}

export async function storedRates(db: PostgresJsDatabase, pair: CurrencyPair, since: string) {
	return db
		.select({ date: fxRate.date, rate: fxRate.rate })
		.from(fxRate)
		.innerJoin(
			fxPair,
			and(eq(fxPair.fromCurrency, fxRate.fromCurrency), eq(fxPair.toCurrency, fxRate.toCurrency)),
		)
		.where(and(isRateOf(pair), gte(fxRate.date, since)))
		.orderBy(asc(fxRate.date));
}

/**
 * Saves what the source published. The first save of a pair drops rows from before pairs were
 * tracked: nobody knows which days those were asked for.
 */
export async function saveRates(
	db: PostgresJsDatabase,
	pair: CurrencyPair,
	rates: PublishedRate[],
	checked: { coveredFrom: string; checkedAt: Date; isFirst: boolean },
) {
	await db.transaction(async (tx) => {
		if (checked.isFirst) {
			const inverse = { ...pair, base: pair.quote, quote: pair.base };
			await tx.delete(fxRate).where(or(isRateOf(pair), isRateOf(inverse)));
		}
		if (rates.length > 0) {
			await tx
				.insert(fxRate)
				.values(
					rates.map((row) => ({
						date: row.date,
						fromCurrency: pair.base,
						toCurrency: pair.quote,
						rate: String(row.rate),
						source: pair.provider.toLowerCase(),
					})),
				)
				.onConflictDoUpdate({
					target: [fxRate.date, fxRate.fromCurrency, fxRate.toCurrency],
					set: { rate: sql`excluded.rate`, source: sql`excluded.source` },
				});
		}
		await tx
			.insert(fxPair)
			.values({
				fromCurrency: pair.base,
				toCurrency: pair.quote,
				coveredFrom: checked.coveredFrom,
				checkedAt: checked.checkedAt,
			})
			.onConflictDoUpdate({
				target: [fxPair.fromCurrency, fxPair.toCurrency],
				set: {
					coveredFrom: sql`least(${fxPair.coveredFrom}, excluded.covered_from)`,
					checkedAt: sql`greatest(${fxPair.checkedAt}, excluded.checked_at)`,
				},
			});
	});
}

function isPair(pair: CurrencyPair) {
	return and(eq(fxPair.fromCurrency, pair.base), eq(fxPair.toCurrency, pair.quote));
}

function isRateOf(pair: CurrencyPair) {
	return and(eq(fxRate.fromCurrency, pair.base), eq(fxRate.toCurrency, pair.quote));
}
