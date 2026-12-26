import { dollars, type StorePages, storeDate } from "./store-server";

type AmazonItem = { id: string; title: string; price: number; quantity?: number };
type AmazonShipment = { status: string; items: AmazonItem[] };
export type AmazonOrder = {
	number: string;
	date: string;
	shipments: AmazonShipment[];
	tax?: number;
	giftCard?: number;
	isCanceled?: boolean;
};
type AmazonPayment = {
	date: string;
	/** Cents as Amazon signs them: a charge is negative. */
	amount: number;
	order: string;
	card?: string;
	status?: string;
};
export type AmazonAccount = {
	customerId: string;
	orders: AmazonOrder[];
	payments: AmazonPayment[];
};

const LIST_PATH = "/your-orders/orders";
const ORDER_PATH = "/your-orders/order-details";
const PAYMENTS_PATH = "/cpe/yourpayments/transactions";

/** Pages with the structure of amazon.com's own, holding made-up orders. */
export function amazonPages(account: AmazonAccount): StorePages {
	return (path, query) => {
		if (path === PAYMENTS_PATH) return { html: paymentsPage(account) };
		if (path === LIST_PATH) return { html: listPage(account) };
		const order = account.orders.find((item) => item.number === query.get("orderID"));
		return path === ORDER_PATH && order ? { html: orderPage(order) } : null;
	};
}

function frame(account: Pick<AmazonAccount, "customerId">, body: string) {
	return `<!doctype html><title>Your account</title><script>window.ue = { customerId: "${account.customerId}" };</script>${body}`;
}

function paymentsPage(account: AmazonAccount) {
	const transactionList = account.payments.map((payment) => ({
		formattedAmount: dollars(payment.amount),
		formattedDate: storeDate(payment.date),
		statusInfo: { label: payment.status ?? (payment.amount < 0 ? "Charged" : "Refunded") },
		orderData: [{ orderDisplayString: `Order #${payment.order}` }],
		paymentMethodDisplayStringData: {
			paymentMethodName: "Visa",
			paymentMethodNumber: { lastDigits: payment.card ?? "" },
		},
	}));
	const state = {
		props: {
			pageProps: {
				state: {
					transactionResponseState: {
						visibleTransactionResponse: { transactionList },
						hasMore: false,
					},
				},
			},
		},
	};
	return frame(
		account,
		`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(state)}</script>`,
	);
}

function listPage(account: AmazonAccount) {
	const cards = account.orders.map(
		(
			order,
		) => `<div class="order-card"><div class="order-header">Order placed ${storeDate(order.date)}
			<span>Order # ${order.number}</span></div>
			<a href="${ORDER_PATH}?orderID=${order.number}">View order details</a></div>`,
	);
	return frame(account, `<div class="your-orders-content-container">${cards.join("")}</div>`);
}

function orderPage(order: AmazonOrder) {
	const subtotal = order.shipments
		.filter((shipment) => !shipment.status.startsWith("Cancel"))
		.flatMap((shipment) => shipment.items)
		.reduce((sum, item) => sum + item.price * (item.quantity ?? 1), 0);
	const tax = order.tax ?? 0;
	const giftCard = order.giftCard ?? 0;
	const summary = [
		["Item(s) Subtotal:", subtotal],
		["Shipping &amp; Handling:", 0],
		["Estimated tax to be collected:", tax],
		...(giftCard ? [["Gift Card Amount:", -giftCard] as const] : []),
		["Grand Total:", subtotal + tax - giftCard],
	] as const;
	return `<!doctype html><title>Order Details</title><div id="orderDetails">
		${order.isCanceled ? '<h4 class="a-alert-heading">This order has been cancelled.</h4>' : ""}
		<div data-component="orderDate">${storeDate(order.date)}</div>
		<div data-component="orderId">${order.number}</div>
		<div data-component="orderSubtotals">${summary
			.map(
				([label, amount]) =>
					`<div class="a-row"><div>${label}</div><div>${dollars(amount)}</div></div>`,
			)
			.join("")}</div>
		<div data-component="orderCard"><div data-component="shipments">${order.shipments
			.map(shipmentBox)
			.join("")}</div></div></div>`;
}

function shipmentBox({ status, items }: AmazonShipment) {
	return `<div class="a-box"><div data-component="shipmentStatus">${status}</div>
		<div data-component="purchasedItems">${items.map(itemRow).join("")}</div></div>`;
}

function itemRow({ id, title, price, quantity }: AmazonItem) {
	return `<div class="a-fixed-left-grid">
		${quantity ? `<div class="od-item-view-qty"><span>${quantity}</span></div>` : ""}
		<div data-component="itemTitle"><a href="/dp/${id}?ref=ppx">${title}</a></div>
		<div data-component="unitPrice"><span class="a-price"><span class="a-offscreen">${dollars(price)}</span></span></div>
	</div>`;
}
