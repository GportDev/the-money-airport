import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { readPage } from "../lib/page-check";
import { readGlassOrder } from "../lib/stores/glass/order-page";

export default defineUnlistedScript(() =>
	readPage(() => readGlassOrder(document, location.pathname.split("/").at(-1) ?? "")),
);
