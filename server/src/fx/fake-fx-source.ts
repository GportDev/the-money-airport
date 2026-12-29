import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import type { CurrencyPair } from "./currency-pair";
import type { FxSource, PublishedRate } from "./fx-source.port";

type FakePair = { rates: Record<string, number>; isDown: boolean };

/** Offline source for tests: `fx/{BASE}-{QUOTE}.json` holds the rates, `.log` every request. */
export class FakeFxSource implements FxSource {
	constructor(private readonly dataDir: string) {}

	async rates(pair: CurrencyPair, start: string, end: string): Promise<PublishedRate[]> {
		const file = path.join(this.dataDir, "fx", `${pair.base}-${pair.quote}`);
		const published = await readPair(`${file}.json`);
		if (!published) return [];
		await appendFile(`${file}.log`, `${JSON.stringify({ provider: pair.provider, start, end })}\n`);
		if (published.isDown) throw new Error("Fake rate source outage");
		return Object.entries(published.rates)
			.filter(([date]) => date >= start && date <= end)
			.map(([date, rate]) => ({ date, rate }));
	}
}

async function readPair(file: string) {
	try {
		return JSON.parse(await readFile(file, "utf8")) as FakePair;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
}
