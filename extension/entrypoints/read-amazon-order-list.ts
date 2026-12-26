import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { readPage } from "../lib/page-check";
import { readOrderList } from "../lib/stores/amazon/order-list";

export default defineUnlistedScript(() => readPage(() => readOrderList(document)));
