import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { readPage } from "../lib/page-check";
import { readOrder } from "../lib/stores/amazon/order";

export default defineUnlistedScript(() => readPage(() => readOrder(document)));
