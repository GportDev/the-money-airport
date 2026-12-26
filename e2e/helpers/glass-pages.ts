import { dollars, type StorePages, storeDate } from "./store-server";

type GlassItem = {
	id: string;
	name: string;
	price: number;
	quantity?: number;
	/** The first number of the store's category path. */
	department?: string;
	state?: "UNAVAILABLE" | "RETURNED";
};
type GlassPayment = { description: string; amount?: number };
export type GlassOrder = {
	number: string;
	date: string;
	caption?: string;
	items: GlassItem[];
	payments: GlassPayment[];
	tax?: number;
	tip?: number;
	refund?: number;
};

const shown = (cents: number) => ({ displayValue: dollars(cents) });

/** Walmart pages: the order's data is in the page's JSON. */
export function walmartPages(orders: GlassOrder[]): StorePages {
	return glassPages(orders, dataPage);
}

/** Sam's Club pages: the prices are only in what the page draws. */
export function samsClubPages(orders: GlassOrder[]): StorePages {
	return glassPages(orders, drawnPage);
}

function glassPages(orders: GlassOrder[], detail: (order: GlassOrder) => string): StorePages {
	return (path) => {
		if (path === "/orders") return { html: listPage(orders) };
		const order = orders.find((item) => path === `/orders/${item.number}`);
		return order ? { html: detail(order) } : null;
	};
}

function listPage(orders: GlassOrder[]) {
	const groups = orders.map(
		(order, index) => `<div data-testid="orderGroup-${index}">
			<div id="caption-${order.number}-x">${order.caption ?? "Delivery"}</div>
			<h3>Purchased on ${storeDate(order.date)}</h3></div>`,
	);
	return `<!doctype html><title>Purchase history</title><h1>Purchase history</h1>${groups.join("")}
		<button data-automation-id="next-pages-button" disabled>Next</button>`;
}

function chargedTotal(order: GlassOrder) {
	return order.items
		.filter((item) => item.state !== "UNAVAILABLE")
		.reduce((sum, item) => sum + item.price, order.tax ?? 0);
}

function dataPage(order: GlassOrder) {
	const categories = ["RECEIVED", "UNAVAILABLE", "RETURNED"].map((type) => ({
		type,
		items: order.items
			.filter((item) => (item.state ?? "RECEIVED") === type)
			.map((item) => ({
				quantity: item.quantity ?? 1,
				productInfo: {
					name: item.name,
					usItemId: item.id,
					categoryPathId: item.department && `${item.department}:1:2`,
				},
				priceInfo: { linePrice: shown(item.price) },
			})),
	}));
	const total = chargedTotal(order);
	const data = {
		id: order.number,
		orderDate: `${order.date}T15:00:00.000Z`,
		priceDetails: {
			taxTotal: shown(order.tax ?? 0),
			grandTotal: shown(total),
			...(order.tip
				? { driverTip: shown(order.tip), grandTotalWithTips: shown(total + order.tip) }
				: {}),
			...(order.refund ? { refund: shown(-order.refund) } : {}),
		},
		paymentMethods: order.payments.map((payment) => ({
			description: payment.description,
			displayValues: payment.amount === undefined ? [] : [dollars(payment.amount)],
		})),
		groups_2101: [{ deliveredDate: `${order.date}T18:00:00.000Z`, categories }],
	};
	const payload = { props: { pageProps: { initialData: { data: { order: data } } } } };
	return `<!doctype html><title>Order details</title><h1>Order</h1>
		<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(payload)}</script>`;
}

function drawnPage(order: GlassOrder) {
	const tiles = order.items.map((item) => {
		const [whole, rest] = (item.price / 100).toFixed(2).split(".");
		return `<div data-testid="itemtile-stack"><a href="/ip/${item.id}"><div data-testid="productName">${item.name}</div></a>
			<div>Qty ${item.quantity ?? 1}</div>
			<div data-testid="line-price"><span><span>$</span><span>${whole}</span><span>${rest}</span></span></div></div>`;
	});
	return `<!doctype html><title>Order details</title><h1>${storeDate(order.date)} purchase</h1>${tiles.join("")}
		<div><span>Tax</span><span>${dollars(order.tax ?? 0)}</span></div>
		<div><span>Total</span><span>${dollars(chargedTotal(order))}</span></div>
		<div>${order.payments.map((payment) => `<p>${payment.description}</p>`).join("")}</div>`;
}
