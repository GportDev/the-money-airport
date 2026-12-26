import { required } from "../../page-check";
import { clean, longDate, yearlessDate } from "../../parse";
import type { PageResult } from "../../types";
import type { GlassListedOrder, GlassOrderList } from "./types";

const CAPTION = '[id^="caption-"]';
export const NEXT_BUTTON = '[data-automation-id="next-pages-button"]';
const EMPTY_TEXT = /no (?:orders|purchases)|haven.t (?:placed|made) any/i;

export function readGlassList(page: Document, today: string): PageResult<GlassOrderList> {
	const captions = [...page.querySelectorAll(CAPTION)].filter((caption) => orderIdOf(caption));
	if (captions.length === 0) {
		return EMPTY_TEXT.test(clean(page.body.textContent))
			? { status: "ok", data: { orders: [], hasNext: false } }
			: { status: "loading" };
	}
	const next = page.querySelector<HTMLButtonElement>(NEXT_BUTTON);
	const byNumber = new Map(
		captions.map((caption) => [orderIdOf(caption), listedOrder(caption, today)]),
	);
	return {
		status: "ok",
		data: { orders: [...byNumber.values()], hasNext: Boolean(next && !next.disabled) },
	};
}

function orderIdOf(caption: Element) {
	return caption.id.match(/^caption-(\w+?)-/)?.[1] ?? "";
}

function listedOrder(caption: Element, today: string): GlassListedOrder {
	const card = required(
		caption.closest('[data-testid^="order-"], [data-testid^="orderGroup-"], section'),
		"an order's card",
	);
	const headings = [...card.querySelectorAll("h2, h3")].map((item) => clean(item.textContent));
	const dateIn = (text: string | undefined) => longDate(text) ?? yearlessDate(text, today);
	const orderedOn = dateIn(headings.find((text) => /purchase/i.test(text)));
	return {
		orderNumber: orderIdOf(caption),
		orderedOn,
		lastSeenOn: orderedOn ?? headings.map(dateIn).find(Boolean) ?? null,
		isStorePurchase: /store|club|scan|fuel/i.test(`${caption.id} ${caption.textContent}`),
	};
}
