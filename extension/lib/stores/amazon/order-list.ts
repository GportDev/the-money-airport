import { required } from "../../page-check";
import { clean, longDate } from "../../parse";
import type { PageResult } from "../../types";
import { orderNumberIn } from "./order-number";
import type { AmazonListedOrder, AmazonOrderList } from "./types";

const CARDS = "div.order-card, div.order";
const LIST =
	"#ordersContainer, .your-orders-content-container, .js-yo-main-content, form.js-time-filter-form";
const DETAIL_LINK = 'a[href*="/order-details?"], a[href*="/order-details/"]';
const UNLISTED_ITEMS = /wholefoodsmarket|\/fopo\/|\/uff\//;

export function readOrderList(page: Document): PageResult<AmazonOrderList> {
	// Amazon sends some cards encrypted and its own page script opens them.
	if (page.querySelector("div.csd-encrypted-sensitive")) {
		return { status: "loading" };
	}
	const cards = [...page.querySelectorAll(CARDS)].filter(
		(card) => !card.parentElement?.closest(CARDS),
	);
	if (cards.length === 0 && !page.querySelector(LIST)) {
		return { status: "unknown", reason: "Could not find the order list" };
	}
	return {
		status: "ok",
		data: {
			orders: cards.map(listedOrder),
			nextPath: page.querySelector("ul.a-pagination li.a-last a")?.getAttribute("href") ?? null,
		},
	};
}

function listedOrder(card: Element): AmazonListedOrder {
	const header = required(card.querySelector(".order-header, .order-info"), "an order's header");
	const orderNumber = required(orderNumberIn(card.innerHTML), "an order number");
	return {
		orderNumber,
		orderedOn: required(longDate(clean(header.textContent)), `the date of an order`),
		detailPath: detailPath(card),
	};
}

function detailPath(card: Element) {
	const href = card.querySelector(DETAIL_LINK)?.getAttribute("href") ?? null;
	const isStoreReceipt = [...card.querySelectorAll(".yohtmlc-shipment-status-primaryText")].some(
		(status) => /purchased at amazon|whole foods market/i.test(status.textContent ?? ""),
	);
	return !href || isStoreReceipt || UNLISTED_ITEMS.test(href) ? null : href;
}
