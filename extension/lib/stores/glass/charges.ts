import type { Charge, Order } from "../../types";
import type { GlassOrderPage } from "./types";

type CardPart = { cardLast4: string | null; amount: number };

/** Every card is its own charge. The driver tip reaches the bank as another one. */
export function glassCharges(order: Order, page: GlassOrderPage, today: string): Charge[] {
	const chargedOn = page.deliveredOn ?? order.orderedOn;
	const base: Omit<Charge, "key" | "amount" | "cardLast4"> = {
		kind: "charge",
		method: "card",
		chargedOn,
		orderNumbers: [order.orderNumber],
		covers: "order",
		itemKeys: [],
	};
	const paid = cardParts(order, page);
	const hasTipCharge = page.tip > 0 && paid.some((card) => card.amount >= page.tip);
	const cards = hasTipCharge ? withoutTip(paid, page.tip) : paid;
	const charges: Charge[] = cards.map((card, index) => ({
		...base,
		key: `${order.orderNumber}:card:${card.cardLast4 ?? index + 1}`,
		amount: card.amount,
		cardLast4: card.cardLast4,
	}));
	if (hasTipCharge) {
		charges.push({
			...base,
			key: `${order.orderNumber}:tip`,
			amount: page.tip,
			cardLast4: cards[0]?.cardLast4 ?? null,
		});
	}
	if (page.refund > 0) {
		charges.push(refundOf(order, page, today));
	}
	return charges.filter((charge) => charge.amount > 0);
}

/** The store does not date a refund, so it counts from the day a sync first sees it. */
function refundOf(order: Order, page: GlassOrderPage, today: string): Charge {
	const card = page.tenders.find((tender) => !tender.isStoreCredit);
	return {
		key: `${order.orderNumber}:refund`,
		kind: "refund",
		method: card || page.tenders.length === 0 ? "card" : "store_credit",
		amount: page.refund,
		chargedOn: today,
		cardLast4: card?.cardLast4 ?? null,
		orderNumbers: [order.orderNumber],
		covers: page.returnedKeys.length > 0 ? "items" : "unknown",
		itemKeys: page.returnedKeys,
	};
}

function cardParts(order: Order, page: GlassOrderPage): CardPart[] {
	const owed = order.total - order.paidOtherwise;
	const cards = page.tenders.filter((tender) => !tender.isStoreCredit);
	const amounts = cards.flatMap((card) => (card.amount === null ? [] : [card.amount]));
	const addsUp = amounts.reduce((sum, amount) => sum + amount, 0) === owed;
	if (cards.length > 1 && amounts.length === cards.length && addsUp) {
		return cards.map((card, index) => ({
			cardLast4: card.cardLast4,
			amount: amounts[index] ?? 0,
		}));
	}
	return owed > 0
		? [{ cardLast4: cards.length === 1 ? (cards[0]?.cardLast4 ?? null) : null, amount: owed }]
		: [];
}

function withoutTip(cards: CardPart[], tip: number) {
	const payer = cards.findIndex((card) => card.amount >= tip);
	return cards.map((card, index) =>
		index === payer ? { ...card, amount: card.amount - tip } : card,
	);
}
