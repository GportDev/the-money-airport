import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { readPage } from "../lib/page-check";
import { readerOptions } from "../lib/reader-options";
import { customerIdOf, readPayments } from "../lib/stores/amazon/payments";
import type { AmazonPayments } from "../lib/stores/amazon/types";
import type { PageResult } from "../lib/types";

export default defineUnlistedScript(async (): Promise<PageResult<AmazonPayments>> => {
	const account = readPage(() => ({ status: "ok", data: customerIdOf(document) }));
	if (account.status !== "ok") {
		return account;
	}
	try {
		const { since, delayMs } = readerOptions();
		const payments = await readPayments(document, since, delayMs);
		return { status: "ok", data: { customerId: account.data, payments } };
	} catch (error) {
		return { status: "unknown", reason: error instanceof Error ? error.message : "Unreadable" };
	}
});
