import { required } from "../../page-check";
import { cents, clean, longDate, uniqueKeys } from "../../parse";
import type { Order, OrderItem, PageResult } from "../../types";
import { orderNumberIn } from "./order-number";

const DETAILS = "#orderDetails, #ordersContainer, #odp-main-section";
const NOT_FOUND = "[data-component='errorbanner']";
const SUMMARY_ROWS =
	"[data-component='orderSubtotals'] div.a-row, #od-subtotals div.a-row, [data-component='chargeSummary'] div.od-line-item-row";
const ITEM = "[data-component='purchasedItems'] .a-fixed-left-grid";
const LEGACY_ITEM = "div:has(> div.yohtmlc-item)";
const SHIPMENT = "[data-component='orderCard'] [data-component='shipments'] .a-box, div.shipment";
const STATUS = "[data-component='shipmentStatus'], .js-shipment-info-container";
const CANCELED = /\bcancell?ed\b/i;
const RETURNED = /\b(return complete|refunded|refund issued)\b/i;

/** Null when Amazon has no such order, which happens for old digital charges. */
export type AmazonOrderPage = { order: Omit<Order, "url">; returnedKeys: string[] } | null;

export function readOrder(page: Document): PageResult<AmazonOrderPage> {
	if (page.querySelector(NOT_FOUND) && !page.querySelector(SUMMARY_ROWS)) {
		return { status: "ok", data: null };
	}
	const details = page.querySelector(DETAILS);
	if (!details) {
		return { status: "unknown", reason: "Could not find the order details" };
	}
	const isCanceled = CANCELED.test(clean(details.querySelector("h4.a-alert-heading")?.textContent));
	const summary = readSummary(details);
	const lines = isCanceled ? [] : readLines(details, summary.subtotal);
	if (!isCanceled && lines.length === 0 && !hasOnlyCanceledShipments(details)) {
		return { status: "unknown", reason: "Could not find the order's items" };
	}
	const isEmpty = lines.length === 0;
	const paidOtherwise = isEmpty ? 0 : summary.paidOtherwise;
	const total = isEmpty ? 0 : required(summary.grandTotal, "the order total") + paidOtherwise;
	return {
		status: "ok",
		data: {
			order: {
				orderNumber: required(orderNumberIn(numberText(details)), "the order number"),
				orderedOn: required(longDate(dateText(details)), "the order date"),
				currency: "USD",
				total,
				tax: summary.tax,
				shipping: summary.shipping,
				paidOtherwise,
				items: lines.map((line) => line.item),
			},
			returnedKeys: lines.filter((line) => line.isReturned).map((line) => line.item.key),
		},
	};
}

function numberText(details: Element) {
	return (
		details.querySelector("[data-component='orderId']") ??
		details.querySelector(".order-date-invoice-item [dir='ltr'], .yohtmlc-order-id [dir='ltr']") ??
		details
	).textContent;
}

function dateText(details: Element) {
	return (
		details.querySelector("[data-component='orderDate']") ??
		details.querySelector("span.order-date-invoice-item, [data-component='briefOrderInfo']")
	)?.textContent;
}

function hasOnlyCanceledShipments(details: Element) {
	const shipments = [...details.querySelectorAll(SHIPMENT)];
	return shipments.length > 0 && shipments.every(isCanceledShipment);
}

function statusOf(shipment: Element) {
	return clean(shipment.querySelector(STATUS)?.textContent);
}

function isCanceledShipment(shipment: Element) {
	return CANCELED.test(statusOf(shipment));
}

/** Gift cards sent by email have no shipment, so their items are read from the whole order. */
function readLines(details: Element, subtotal: number | null) {
	const keyOf = uniqueKeys();
	const found = [...details.querySelectorAll(SHIPMENT)];
	const shipments = found.length > 0 ? found : [details];
	return shipments.flatMap((shipment, index) => {
		if (isCanceledShipment(shipment)) {
			return [];
		}
		const rows = itemRows(shipment);
		const isReturned = RETURNED.test(statusOf(shipment));
		const onlyItemPrice = shipments.length === 1 && rows.length === 1 ? subtotal : null;
		return rows.map((row) => ({
			item: readItem(row, { shipment: String(index + 1), onlyItemPrice, keyOf }),
			isReturned,
		}));
	});
}

function itemRows(shipment: Element) {
	const modern = shipment.querySelectorAll(ITEM);
	return [...(modern.length > 0 ? modern : shipment.querySelectorAll(LEGACY_ITEM))];
}

type ItemContext = {
	shipment: string;
	/** The order's subtotal when it has one item, for layouts that show no item price. */
	onlyItemPrice: number | null;
	keyOf: (key: string) => string;
};

function readItem(row: Element, { shipment, onlyItemPrice, keyOf }: ItemContext): OrderItem {
	const link = row.querySelector<HTMLAnchorElement>(
		"[data-component='itemTitle'] a, .yohtmlc-item a, .yohtmlc-product-title a",
	);
	const title = required(
		clean(
			(link ?? row.querySelector("[data-component='itemTitle'], .yohtmlc-item a"))?.textContent,
		),
		"an item's title",
	);
	const productId =
		link?.getAttribute("href")?.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/)?.[1] ?? null;
	const quantityText = clean(
		row.querySelector(".od-item-view-qty, .item-view-qty, .product-image__qty")?.textContent,
	);
	const quantity = quantityText ? Number(quantityText) : 1;
	const unitPrice = cents(
		row.querySelector("[data-component='unitPrice'] .a-offscreen, .a-color-price")?.textContent,
	);
	return {
		key: keyOf(productId ?? title.slice(0, 80)),
		productId,
		title,
		department: null,
		quantity,
		price: required(unitPrice === null ? onlyItemPrice : unitPrice * quantity, "an item's price"),
		tax: null,
		shipment,
	};
}

/** The order summary, by label. Discounts are left to the item shares. */
function readSummary(details: Element) {
	const rows = [...details.querySelectorAll(SUMMARY_ROWS)].flatMap((row) => {
		const cells = row.querySelectorAll(":scope > div");
		const amount = cents(cells[cells.length - 1]?.textContent);
		return cells.length < 2 || amount === null
			? []
			: [{ label: clean(cells[0]?.textContent).toLowerCase(), amount }];
	});
	const sum = (pattern: RegExp) => {
		const found = rows.filter((row) => pattern.test(row.label));
		return found.length > 0 ? found.reduce((total, row) => total + row.amount, 0) : null;
	};
	const grandTotal = rows.find((row) => /grand total|total for this order/.test(row.label));
	return {
		grandTotal: grandTotal?.amount ?? null,
		subtotal: sum(/^item\(?s?\)? subtotal/),
		tax: sum(/^(estimated )?(tax|vat)\b(?! refund)/),
		shipping: sum(/^(shipping|postage|free shipping)/),
		paidOtherwise: Math.abs(sum(/^(gift card|reward)/) ?? 0),
	};
}
