import { groupBy } from "./group-by";

const ESTIMATE_TOLERANCE = 2;
const MAX_SHIPMENTS = 12;

export type BehindItem = {
	id: string;
	itemKey: string;
	price: number;
	tax: number | null;
	shipment: string | null;
};
export type BehindOrder = { total: number; paidOtherwise: number; items: BehindItem[] };
export type BehindCharge = {
	amount: number;
	covers: string;
	itemKeys: string[];
	orderNumbers: string[];
};

/** The items a charge paid for, or null when the store's data does not settle it. */
export function itemsBehind(charge: BehindCharge, orders: BehindOrder[]): BehindItem[] | null {
	if (orders.length < charge.orderNumbers.length) {
		return null;
	}
	const items = orders.flatMap((order) => order.items);
	const found = pickItems(charge, orders, items);
	return found && found.length > 0 ? found : null;
}

function pickItems(charge: BehindCharge, orders: BehindOrder[], items: BehindItem[]) {
	if (charge.covers === "items") {
		return items.filter((item) => charge.itemKeys.includes(item.itemKey));
	}
	const [order] = orders;
	if (charge.covers === "order" || orders.length > 1 || !order) {
		return items;
	}
	if (charge.amount === order.total - order.paidOtherwise) {
		return items;
	}
	return itemsOfShipments(charge.amount, order);
}

/** The shipments that add up to the charge, only when a single combination does. */
function itemsOfShipments(amount: number, order: BehindOrder) {
	const shipments = [...groupBy(order.items, (item) => item.shipment).values()];
	if (shipments.length < 2 || shipments.length > MAX_SHIPMENTS) {
		return null;
	}
	const matches: BehindItem[][] = [];
	for (let mask = 1; mask < 2 ** shipments.length; mask += 1) {
		const items = shipments.filter((_, index) => mask & (1 << index)).flat();
		if (addsUpTo(amount, items, order)) {
			matches.push(items);
		}
	}
	return matches.length === 1 ? (matches[0] ?? null) : null;
}

/** By price, by price and tax, or by the items' proportion of the order's total. */
function addsUpTo(amount: number, items: BehindItem[], order: BehindOrder) {
	const price = priceOf(items);
	const tax = items.every((item) => item.tax !== null)
		? items.reduce((sum, item) => sum + (item.tax ?? 0), 0)
		: 0;
	if (amount === price || amount === price + tax) {
		return true;
	}
	const orderPrice = priceOf(order.items);
	const estimate = orderPrice === 0 ? 0 : (order.total * price) / orderPrice;
	return Math.abs(amount - estimate) <= ESTIMATE_TOLERANCE;
}

function priceOf(items: BehindItem[]) {
	return items.reduce((sum, item) => sum + item.price, 0);
}
