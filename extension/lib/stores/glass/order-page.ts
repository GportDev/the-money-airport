import { required } from "../../page-check";
import { cents, clean, lastFour, longDate, uniqueKeys } from "../../parse";
import type { OrderItem, PageResult } from "../../types";
import { creditIn, orderFromData } from "./order-data";
import { isStoreCredit } from "./tenders";
import type { GlassOrderPage, GlassTender } from "./types";

const TILE = '[data-testid="itemtile-stack"]';
const SUMMARY_LABELS = {
	tax: /^(?:tax|taxes)$/i,
	tip: /^(?:driver tip|tip)$/i,
	total: /^(?:total|order total)$/i,
	refund: /^refund(?: total)?$/i,
	fee: /^(?:free )?(?:delivery|express|shipping|bag)\b/i,
};

/** Reads the order from the page's JSON when it has prices, else from what the page shows. */
export function readGlassOrder(page: Document, orderNumber: string): PageResult<GlassOrderPage> {
	const fromData = orderFromData(page);
	if (fromData) {
		return { status: "ok", data: fromData };
	}
	const tiles = [...page.querySelectorAll(TILE)];
	const summary = readSummary(page);
	if (tiles.length === 0 || summary.total === null) {
		return { status: "loading" };
	}
	const keyOf = uniqueKeys();
	const tenders = readTenders(page);
	return {
		status: "ok",
		data: {
			order: {
				orderNumber,
				orderedOn: longDate(headingText(page)),
				currency: "USD",
				total: summary.total,
				tax: summary.tax,
				shipping: summary.fees,
				paidOtherwise: creditIn(tenders),
				items: tiles.filter((tile) => !wasNotCharged(tile)).map((tile) => readTile(tile, keyOf)),
			},
			deliveredOn: null,
			tip: summary.tip ?? 0,
			refund: Math.abs(summary.refund ?? 0),
			returnedKeys: [],
			tenders,
		},
	};
}

function headingText(page: Document) {
	const heading = page.querySelector(".print-bill-date") ?? page.querySelector("h1");
	return heading?.textContent ?? "";
}

/** The label above a group of tiles says when the store did not have or canceled them. */
function wasNotCharged(tile: Element) {
	for (let node: Element | null = tile; node; node = node.parentElement) {
		const label = clean(node.previousElementSibling?.textContent);
		if (/^(?:\d+\s+)?(?:unavailable|cancell?ed)(?:\s|$)/i.test(label)) {
			return true;
		}
	}
	return false;
}

function readTile(tile: Element, keyOf: (key: string) => string): OrderItem {
	const title = required(
		clean(tile.querySelector('[data-testid="productName"]')?.textContent),
		"an item's title",
	);
	const href = tile.querySelector('a[href*="/ip/"]')?.getAttribute("href");
	const productId = href?.match(/\/ip\/(?:[^/?]+\/)?(\w+)/)?.[1] ?? null;
	const quantity = clean(tile.textContent).match(/\bQty (\d+)/)?.[1];
	return {
		key: keyOf(productId ?? title.slice(0, 80)),
		productId,
		title,
		department: null,
		// A weighed item is one line at its final price.
		quantity: Number(quantity ?? 1),
		price: required(linePrice(tile), "an item's price"),
		tax: null,
		shipment: null,
	};
}

/** Sam's Club draws "$", "3" and "10" in separate boxes for $3.10. */
function linePrice(tile: Element) {
	const box = tile.querySelector('[data-testid="line-price"]');
	const pieces = [...(box?.querySelectorAll("span") ?? [])]
		.filter((span) => span.childElementCount === 0)
		.map((span) => clean(span.textContent))
		.filter(Boolean);
	const isSplit = pieces.length === 3 && pieces[0] === "$" && /^\d{2}$/.test(pieces[2] ?? "");
	return cents(isSplit ? `$${pieces[1]}.${pieces[2]}` : box?.textContent);
}

/** The summary is label and amount pairs; the markup around them differs by store and layout. */
function readSummary(page: Document) {
	const texts = visibleTexts(page);
	const after = (pattern: RegExp) => {
		const index = texts.findLastIndex((text) => pattern.test(text));
		return index < 0 ? null : amountAfter(texts, index);
	};
	const fees = texts.flatMap((text, index) =>
		SUMMARY_LABELS.fee.test(text) ? (amountAfter(texts, index) ?? []) : [],
	);
	return {
		tax: after(SUMMARY_LABELS.tax),
		tip: after(SUMMARY_LABELS.tip),
		total: after(SUMMARY_LABELS.total),
		refund: after(SUMMARY_LABELS.refund),
		fees: fees.length > 0 ? fees.reduce((sum, fee) => sum + fee, 0) : null,
	};
}

/** Amounts right after a label. The last one counts: an earlier one is the crossed-out price. */
function amountAfter(texts: string[], index: number) {
	const amounts: number[] = [];
	for (const text of texts.slice(index + 1)) {
		const amount = /^[-−+]?\s*\$[\d,.]+$/.test(text) ? cents(text) : null;
		if (amount === null) {
			break;
		}
		amounts.push(amount);
	}
	return amounts.at(-1) ?? null;
}

function visibleTexts(page: Document) {
	const root = page.querySelector(".bill-order-payment-spacing") ?? page.body;
	const walker = page.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	const texts: string[] = [];
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const isHiddenLabel = node.parentElement?.closest(
			"script, style, .ld_Ec, [data-testid='itemtile-stack']",
		);
		const text = clean(node.textContent).replace(/\uFEFF/g, "");
		if (text && !isHiddenLabel) {
			texts.push(text);
		}
	}
	return texts;
}

function readTenders(page: Document): GlassTender[] {
	const rows = [...page.querySelectorAll('[aria-labelledby^="card-description-"]')];
	const byId = new Map(rows.map((row) => [row.getAttribute("aria-labelledby"), row]));
	if (byId.size > 0) {
		return [...byId.values()].map((label) => {
			const row = label.closest(".flex.items-center") ?? label.parentElement;
			const text = clean(label.textContent);
			return {
				cardLast4: lastFour(text),
				isStoreCredit: isStoreCredit(text),
				amount: cents(row?.querySelector(".tr")?.textContent),
			};
		});
	}
	const cards = clean(page.body.textContent).match(/ending in \d{4}/gi) ?? [];
	return [...new Set(cards)].map((text) => ({
		cardLast4: lastFour(text),
		isStoreCredit: false,
		amount: null,
	}));
}
