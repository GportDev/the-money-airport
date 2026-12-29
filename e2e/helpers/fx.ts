import { existsSync, readFileSync, rmSync } from "node:fs";
import { runSql } from "./db";
import { fakePath, writeFake } from "./fakes";

const SEEDED_DAYS = 800;

/** How `fx/fx-pair.ts` stores a pair: Reais per unit, otherwise alphabetical. */
function storedPair(from: string, to: string) {
	if (![from, to].every((code) => /^[A-Z]{3}$/.test(code))) throw new Error("Bad currency");
	const isInverse = from === "BRL" || (to !== "BRL" && from > to);
	return isInverse ? { base: to, quote: from, isInverse } : { base: from, quote: to, isInverse };
}

function pairFile(from: string, to: string, extension: "json" | "log") {
	const { base, quote } = storedPair(from, to);
	return fakePath("fx", `${base}-${quote}.${extension}`);
}

function pairFilter(from: string, to: string) {
	const { base, quote } = storedPair(from, to);
	return `from_currency = '${base}' and to_currency = '${quote}'`;
}

/** One rate for every day, already checked, so the fake source is never asked. */
export function seedFxRate(from: string, to: string, rate: string) {
	const { base, quote, isInverse } = storedPair(from, to);
	const stored = isInverse ? 1 / Number(rate) : Number(rate);
	runSql(
		`insert into fx_rate (date, from_currency, to_currency, rate, source)
		select day::date, '${base}', '${quote}', ${stored}, 'test'
		from generate_series(current_date - ${SEEDED_DAYS}, current_date + 1, interval '1 day') day
		on conflict (date, from_currency, to_currency) do update set rate = excluded.rate;
		insert into fx_pair (from_currency, to_currency, covered_from, checked_at)
		values ('${base}', '${quote}', '2000-01-01', now())
		on conflict (from_currency, to_currency)
		do update set covered_from = excluded.covered_from, checked_at = excluded.checked_at;`,
	);
}

/** What the fake source publishes for a pair, with nothing stored and no request logged yet. */
export function publishRates(
	from: string,
	to: string,
	rates: Record<string, number>,
	options: { isDown?: boolean } = {},
) {
	forgetRates(from, to);
	rmSync(pairFile(from, to, "log"), { force: true });
	writeFake(pairFile(from, to, "json"), { rates, isDown: options.isDown ?? false });
}

export function forgetRates(from: string, to: string) {
	runSql(
		`delete from fx_rate where ${pairFilter(from, to)}; delete from fx_pair where ${pairFilter(from, to)};`,
	);
}

/** Rates the app stored on an earlier visit, last checked `checkedHoursAgo` hours ago. */
export function storeRates(
	from: string,
	to: string,
	rates: Record<string, number>,
	checkedHoursAgo: number,
) {
	const { base, quote } = storedPair(from, to);
	const rows = Object.entries(rates)
		.map(([date, rate]) => `('${date}', '${base}', '${quote}', ${rate}, 'test')`)
		.join(", ");
	runSql(
		`insert into fx_rate (date, from_currency, to_currency, rate, source) values ${rows};
		insert into fx_pair (from_currency, to_currency, covered_from, checked_at)
		values ('${base}', '${quote}', '2000-01-01', now() - interval '${Math.trunc(checkedHoursAgo)} hours');`,
	);
}

export type RateRequest = { provider: string; start: string; end: string };

export function rateRequests(from: string, to: string): RateRequest[] {
	const file = pairFile(from, to, "log");
	if (!existsSync(file)) return [];
	return readFileSync(file, "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as RateRequest);
}
