import { addDays } from "./dates";

export type RemittanceCost = { fixedFee: number; feeBps: number };

export type RemittanceEstimate = {
	/** Ledger cents to bring the month's lowest day back up to the Safety buffer. */
	short: number;
	/** Ledger currency per 1 Base (R$ 5.56 per $). */
	rate: number;
	fixedFee: number;
	feeBps: number;
	/** Base cents to send, rounded up to the whole unit. */
	send: number;
	/** Ledger cents that `send` buys after fees. */
	receive: number;
	sendDate: string;
	arrivalDate: string;
};

const BPS = 10_000;
const CENTS_PER_UNIT = 100;
/** Remittances land the next day; send two business days before the first short day. */
const ARRIVAL_DAYS = 1;
const LEAD_BUSINESS_DAYS = 2;

/** Base cents needed so that, after fees, the ledger receives `short`. */
export function sendFor(short: number, rate: number, cost: RemittanceCost) {
	const raw = (short / rate) * (1 + cost.feeBps / BPS) + cost.fixedFee;
	return Math.ceil(raw / CENTS_PER_UNIT) * CENTS_PER_UNIT;
}

/** Ledger cents `send` Base cents buy after the fixed and percent fees. */
export function receiveFor(send: number, rate: number, cost: RemittanceCost) {
	return Math.max(0, Math.round(((send - cost.fixedFee) / (1 + cost.feeBps / BPS)) * rate));
}

export function estimateRemittance(input: {
	short: number;
	rate: number;
	cost: RemittanceCost;
	firstShortDate: string;
	today: string;
}): RemittanceEstimate {
	const send = sendFor(input.short, input.rate, input.cost);
	const sendDate = sendDateBefore(input.firstShortDate, input.today);
	return {
		short: input.short,
		rate: input.rate,
		...input.cost,
		send,
		receive: receiveFor(send, input.rate, input.cost),
		sendDate,
		arrivalDate: addDays(sendDate, ARRIVAL_DAYS),
	};
}

/** Two business days before the short day, never before tomorrow. */
function sendDateBefore(firstShortDate: string, today: string) {
	let date = firstShortDate;
	let left = LEAD_BUSINESS_DAYS;
	while (left > 0) {
		date = addDays(date, -1);
		const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
		if (weekday !== 0 && weekday !== 6) left -= 1;
	}
	const tomorrow = addDays(today, 1);
	return date < tomorrow ? tomorrow : date;
}
