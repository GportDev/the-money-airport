export type ReaderOptions = { since: string; today: string; delayMs: number };

declare global {
	var retailReaderOptions: ReaderOptions | undefined;
}

/** Set by the background just before it runs a reader script in the page. */
export function readerOptions(): ReaderOptions {
	const options = globalThis.retailReaderOptions;
	if (!options) {
		throw new Error("The reader ran without its options");
	}
	return options;
}
