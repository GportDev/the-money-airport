import { uniqueKeys } from "../../parse";
import type { Charge } from "../../types";
import type { AmazonPayment } from "./types";

/** The charges to send with a batch: those whose orders are all read and end in this batch. */
export function chargesOf(
	payments: AmazonPayment[],
	read: Set<string>,
	batch: Set<string>,
	returnedKeys: Map<string, string[]>,
): Charge[] {
	const keyOf = uniqueKeys();
	const charges = payments.map((payment) => ({ payment, key: keyOf(baseKey(payment)) }));
	return charges
		.filter(
			({ payment }) =>
				payment.amount !== 0 &&
				payment.orderNumbers.length > 0 &&
				payment.orderNumbers.every((order) => read.has(order)) &&
				payment.orderNumbers.some((order) => batch.has(order)),
		)
		.map(({ payment, key }) => ({
			key,
			kind: payment.amount < 0 ? "charge" : "refund",
			method: payment.isStoreCredit ? "store_credit" : "card",
			amount: Math.abs(payment.amount),
			chargedOn: payment.date,
			cardLast4: payment.cardLast4,
			orderNumbers: payment.orderNumbers,
			...itemsOf(payment, payments, returnedKeys),
		}));
}

/** Amazon gives a charge no id. Its facts are stable once it is settled. */
function baseKey(payment: AmazonPayment) {
	const orders = [...payment.orderNumbers].sort().join(",");
	return [payment.date, payment.amount, payment.cardLast4 ?? "", orders].join("|");
}

/** Returned items are known only when an order had one refund: that refund paid for them all. */
function itemsOf(
	payment: AmazonPayment,
	payments: AmazonPayment[],
	returnedKeys: Map<string, string[]>,
): Pick<Charge, "covers" | "itemKeys"> {
	const [order] = payment.orderNumbers;
	const returned = order && payment.orderNumbers.length === 1 ? returnedKeys.get(order) : undefined;
	const refunds = payments.filter(
		(other) => other.amount > 0 && other.orderNumbers.some((number) => number === order),
	);
	return payment.amount > 0 && returned?.length && refunds.length === 1
		? { covers: "items", itemKeys: returned }
		: { covers: "unknown", itemKeys: [] };
}
