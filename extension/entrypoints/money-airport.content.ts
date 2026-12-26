import { browser } from "wxt/browser";
import { defineContentScript } from "wxt/utils/define-content-script";
import { EXTENSION_SOURCE, PAGE_SOURCE, type PageMessage } from "../lib/messages";

const ALLOWED_TYPES = ["accounts", "open-connect", "sync"];

/** Lets the Retail Sync tab see that the extension is here and ask it to sync. */
export default defineContentScript({
	matches: [`${import.meta.env.WXT_APP_ORIGIN}/*`],
	runAt: "document_start",
	main() {
		window.addEventListener("message", async (event: MessageEvent<PageMessage>) => {
			const isFromPage = event.source === window && event.data?.source === PAGE_SOURCE;
			if (!isFromPage || !ALLOWED_TYPES.includes(event.data.message?.type)) {
				return;
			}
			const reply = await ask(event.data.message);
			window.postMessage(
				{ source: EXTENSION_SOURCE, requestId: event.data.requestId, ...reply },
				window.location.origin,
			);
		});
	},
});

/** After an update or a removal the page still holds the old script, which can no longer ask. */
async function ask(message: PageMessage["message"]): Promise<{ answer: unknown; isLost: boolean }> {
	try {
		return { answer: await browser.runtime.sendMessage(message), isLost: false };
	} catch (_error) {
		return { answer: null, isLost: true };
	}
}
