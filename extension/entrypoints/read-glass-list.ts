import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { readPage } from "../lib/page-check";
import { readerOptions } from "../lib/reader-options";
import { readGlassList } from "../lib/stores/glass/order-list";

export default defineUnlistedScript(() =>
	readPage(() => readGlassList(document, readerOptions().today)),
);
