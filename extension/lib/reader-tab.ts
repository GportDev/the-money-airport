import { browser, type PublicPath } from "wxt/browser";
import { DRAW_TIMEOUT_MS, PAGE_DELAY_MS } from "./config";
import type { ReaderOptions } from "./reader-options";
import { SyncStop } from "./sync-stop";
import type { PageResult } from "./types";

/** The built `entrypoints/read-*.ts` files. */
type ReaderScript = Extract<PublicPath, `/read-${string}`>;

const LOAD_TIMEOUT_MS = 45_000;
const POLL_MS = 250;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One inactive tab that opens store pages one after another, never faster than the page delay. */
export class ReaderTab {
	private constructor(
		private readonly tabId: number,
		private readonly options: Omit<ReaderOptions, "delayMs">,
	) {}

	static async open(options: Omit<ReaderOptions, "delayMs">) {
		const tab = await browser.tabs.create({ active: false, url: "about:blank" });
		if (tab.id === undefined) {
			throw new Error("Chrome did not open a tab");
		}
		return new ReaderTab(tab.id, options);
	}

	async close() {
		// The User may have closed it already.
		await browser.tabs.remove(this.tabId).catch(() => undefined);
	}

	async goTo(url: string) {
		await wait(PAGE_DELAY_MS);
		await browser.tabs.update(this.tabId, { url });
		await this.loaded();
	}

	async click(selector: string) {
		await wait(PAGE_DELAY_MS);
		await browser.scripting.executeScript({
			target: { tabId: this.tabId },
			func: (target: string) => document.querySelector<HTMLElement>(target)?.click(),
			args: [selector],
		});
	}

	/** Runs a reader script until the page is ready, or stops the sync with the page's reason. */
	async read<T>(script: ReaderScript, isReady: (data: T) => boolean = () => true): Promise<T> {
		const deadline = Date.now() + DRAW_TIMEOUT_MS;
		while (true) {
			const result = await this.run<T>(script);
			if (result.status === "ok" && isReady(result.data)) {
				return result.data;
			}
			if (result.status !== "ok" && result.status !== "loading") {
				throw stopFor(result);
			}
			if (Date.now() > deadline) {
				throw new SyncStop("failed", "A store page did not look as expected");
			}
			await wait(POLL_MS);
		}
	}

	private async run<T>(script: ReaderScript): Promise<PageResult<T>> {
		const target = { tabId: this.tabId };
		await browser.scripting.executeScript({
			target,
			func: (options: ReaderOptions) => {
				globalThis.retailReaderOptions = options;
			},
			args: [{ ...this.options, delayMs: PAGE_DELAY_MS }],
		});
		const [injection] = await browser.scripting.executeScript({ target, files: [script] });
		// The script's return value: every reader returns a PageResult.
		return (
			(injection?.result as PageResult<T> | undefined) ?? {
				status: "unknown",
				reason: "The page could not be read",
			}
		);
	}

	private async loaded() {
		const deadline = Date.now() + LOAD_TIMEOUT_MS;
		// The tab keeps its old "complete" for a moment after the new address is set.
		await wait(POLL_MS);
		while (Date.now() < deadline) {
			const tab = await browser.tabs.get(this.tabId).catch(() => null);
			if (!tab) {
				throw new SyncStop("failed", "The tab that reads the store was closed");
			}
			if (tab.status === "complete") {
				return;
			}
			await wait(POLL_MS);
		}
		throw new SyncStop("failed", "A store page took too long to load");
	}
}

function stopFor(result: Exclude<PageResult<never>, { status: "ok" | "loading" }>) {
	switch (result.status) {
		case "signed_out":
			return new SyncStop("signed_out", "The store asks for a sign-in");
		case "blocked":
			return new SyncStop("blocked", "The store asks to confirm you are a person");
		case "unknown":
			return new SyncStop("failed", result.reason);
	}
}
