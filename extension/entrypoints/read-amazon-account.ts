import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { readPage } from "../lib/page-check";
import { customerIdOf } from "../lib/stores/amazon/payments";

export default defineUnlistedScript(() =>
	readPage(() => ({ status: "ok", data: customerIdOf(document) })),
);
