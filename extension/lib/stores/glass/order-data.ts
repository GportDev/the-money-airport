import { required } from "../../page-check";
import { cents, clean, lastFour, longDate, uniqueKeys } from "../../parse";
import type { OrderItem } from "../../types";
import { departmentOf } from "./departments";
import { isStoreCredit } from "./tenders";
import type { GlassOrderPage, GlassTender } from "./types";

type Shown = { displayValue?: string };
type DataItem = {
	productInfo?: { name?: string; usItemId?: string; categoryPathId?: string };
	quantity?: number;
	priceInfo?: { linePrice?: Shown };
};
type DataCategory = { type?: string; items?: DataItem[] };
type DataGroup = {
	status?: { message?: { parts?: { text?: string }[] } };
	deliveredDate?: string;
	items?: DataItem[];
	categories?: DataCategory[];
	subGroups?: { categories?: DataCategory[] }[];
};
type DataOrder = {
	id?: string;
	orderDate?: string;
	title?: string;
	priceDetails?: {
		taxTotal?: Shown;
		driverTip?: Shown;
		grandTotal?: Shown;
		grandTotalWithTips?: Shown;
		refund?: Shown;
		fees?: (Shown & { label?: string })[];
	};
	paymentMethods?: {
		cardType?: string;
		paymentType?: string;
		description?: string;
		displayValues?: (Shown | string)[];
	}[];
	groups_2101?: DataGroup[];
};

const NOT_CHARGED = /^(UNAVAILABLE|CANCEL)/;
const RETURNED = "RETURNED";

/** The order inside the page's JSON, when it is there with item prices. */
export function orderFromData(page: Document): GlassOrderPage | null {
	const text = page.querySelector("script#__NEXT_DATA__")?.textContent;
	const order = text ? orderNode(JSON.parse(text)) : null;
	const lines = order ? linesOf(order) : [];
	if (!order || lines.length === 0) {
		return null;
	}
	const price = order.priceDetails ?? {};
	const tip = amountOf(price.driverTip) ?? 0;
	const total = required(
		amountOf(price.grandTotalWithTips) ??
			(price.grandTotal ? (amountOf(price.grandTotal) ?? 0) + tip : null),
		"the order total",
	);
	const tenders = (order.paymentMethods ?? []).map(tenderOf);
	const deliveredOn = (order.groups_2101 ?? []).map((group) => group.deliveredDate).find(Boolean);
	return {
		order: {
			orderNumber: required(order.id, "the order number"),
			orderedOn: order.orderDate?.slice(0, 10) ?? longDate(order.title),
			currency: "USD",
			total,
			tax: amountOf(price.taxTotal),
			shipping: feesOf(price.fees),
			paidOtherwise: creditIn(tenders),
			items: lines.map((line) => line.item),
		},
		deliveredOn: deliveredOn?.slice(0, 10) ?? null,
		tip,
		refund: Math.abs(amountOf(price.refund) ?? 0),
		returnedKeys: lines.filter((line) => line.isReturned).map((line) => line.item.key),
		tenders,
	};
}

/** The JSON is the store's, so the path to the order is checked step by step. */
function orderNode(payload: unknown): DataOrder | null {
	let node = payload;
	for (const step of ["props", "pageProps", "initialData", "data", "order"]) {
		node = typeof node === "object" && node ? (node as Record<string, unknown>)[step] : null;
	}
	return (node as DataOrder | null) ?? null;
}

function amountOf(shown: Shown | undefined) {
	return cents(shown?.displayValue);
}

function feesOf(fees: (Shown & { label?: string })[] | undefined) {
	const amounts = (fees ?? []).flatMap((fee) => amountOf(fee) ?? []);
	return amounts.length > 0 ? amounts.reduce((sum, amount) => sum + amount, 0) : null;
}

export function creditIn(tenders: GlassTender[]) {
	return tenders
		.filter((tender) => tender.isStoreCredit)
		.reduce((sum, tender) => sum + (tender.amount ?? 0), 0);
}

function tenderOf(method: NonNullable<DataOrder["paymentMethods"]>[number]): GlassTender {
	const amounts = (method.displayValues ?? []).flatMap(
		(value) => cents(typeof value === "string" ? value : value.displayValue) ?? [],
	);
	return {
		cardLast4: lastFour(method.description),
		isStoreCredit: isStoreCredit(`${method.cardType} ${method.paymentType} ${method.description}`),
		amount: amounts.length > 0 ? amounts.reduce((sum, amount) => sum + amount, 0) : null,
	};
}

function linesOf(order: DataOrder) {
	const keyOf = uniqueKeys();
	return (order.groups_2101 ?? []).flatMap((group) => {
		const status = clean(group.status?.message?.parts?.map((part) => part.text).join(" "));
		if (/\bcancell?ed\b/i.test(status)) {
			return [];
		}
		return chargedItems(group).map(({ item, isReturned }) => ({
			item: toItem(item, keyOf),
			isReturned,
		}));
	});
}

/** Categories hold what was charged; the flat list also has items the store did not have. */
function chargedItems(group: DataGroup) {
	const categories = group.categories?.length
		? group.categories
		: (group.subGroups ?? []).flatMap((part) => part.categories ?? []);
	if (categories.some((category) => category.items)) {
		return categories
			.filter((category) => !NOT_CHARGED.test(category.type?.toUpperCase() ?? ""))
			.flatMap((category) =>
				(category.items ?? []).map((item) => ({
					item,
					isReturned: category.type?.toUpperCase() === RETURNED,
				})),
			);
	}
	return (group.items ?? []).map((item) => ({ item, isReturned: false }));
}

function toItem(item: DataItem, keyOf: (key: string) => string): OrderItem {
	const title = required(clean(item.productInfo?.name), "an item's title");
	const productId = item.productInfo?.usItemId ?? null;
	return {
		key: keyOf(productId ?? title.slice(0, 80)),
		productId,
		title,
		department: departmentOf(item.productInfo?.categoryPathId),
		quantity: item.quantity || 1,
		price: required(amountOf(item.priceInfo?.linePrice), "an item's price"),
		tax: null,
		shipment: null,
	};
}
