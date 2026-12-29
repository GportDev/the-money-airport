import { addDays } from "../forecast/dates";
import { monthFromIndex, monthIndex } from "../forecast/installments";

/** One parcela the bank already posted, with its whole amount as a positive number. */
export type PostedParcela = {
	transactionId: string;
	name: string;
	isoCurrencyCode: string;
	date: string;
	number: number;
	count: number;
	purchasedOn: string | null;
	amount: number;
};

export type StatementCycle = {
	closeDay: number | null;
	latest: { periodStart: string; periodEnd: string } | null;
};

/** A purchase with parcelas still to come, seen from its newest one. */
export type OpenParcela = PostedParcela & {
	/** The Statement close month (YYYY-MM) that bills the newest parcela. */
	closeMonth: string;
};

/**
 * Purchases in the newest billing period that still have parcelas to come. One whose last parcela
 * is in an older period was paid off early or refunded, so nothing more is expected from it.
 */
export function openParcelas(posted: PostedParcela[], cycle: StatementCycle): OpenParcela[] {
	const placed = posted.map((row) => ({ ...row, closeMonth: closeMonthOf(row.date, cycle) }));
	const latestClose = cycle.latest?.periodEnd.slice(0, 7) ?? newestMonth(placed);
	return purchasesIn(placed)
		.map((parcelas) => parcelas.reduce((best, row) => (row.number > best.number ? row : best)))
		.filter((newest) => newest.number < newest.count && newest.closeMonth >= latestClose);
}

/** What each future Statement bills for a purchase; the posted parcelas are left out. */
export function comingParcelas(newest: OpenParcela) {
	const month = monthIndex(newest.closeMonth);
	return Array.from({ length: newest.count - newest.number }, (_, index) => ({
		month: monthFromIndex(month + index + 1),
		amount: newest.amount,
	}));
}

/** Parcelas of one purchase share its day and count, and differ by cents of rounding at most. */
function purchasesIn(rows: OpenParcela[]) {
	const purchases: OpenParcela[][] = [];
	for (const row of rows) {
		const same = purchases.find(
			(parcelas) =>
				parcelas.every((other) => other.number !== row.number) &&
				parcelas.some((other) => isSamePurchase(other, row)),
		);
		if (same) same.push(row);
		else purchases.push([row]);
	}
	return purchases;
}

function isSamePurchase(a: OpenParcela, b: OpenParcela) {
	return (
		a.count === b.count &&
		Math.abs(a.amount - b.amount) <= a.count &&
		(a.purchasedOn && b.purchasedOn
			? a.purchasedOn === b.purchasedOn
			: firstCloseMonth(a) === firstCloseMonth(b))
	);
}

function firstCloseMonth(row: OpenParcela) {
	return monthIndex(row.closeMonth) - row.number;
}

function closeMonthOf(date: string, { closeDay, latest }: StatementCycle) {
	if (latest && date >= latest.periodStart && date <= latest.periodEnd) {
		return latest.periodEnd.slice(0, 7);
	}
	const closesNextMonth = closeDay !== null && Number(date.slice(8, 10)) > closeDay;
	const month = monthFromIndex(monthIndex(date) + (closesNextMonth ? 1 : 0));
	// The bank can close a day early or late; what comes after a close is never in it.
	const isAfterLatest = latest !== null && date >= addDays(latest.periodEnd, 1);
	const nextClose = latest ? monthFromIndex(monthIndex(latest.periodEnd) + 1) : month;
	return isAfterLatest && month < nextClose ? nextClose : month;
}

function newestMonth(rows: { closeMonth: string }[]) {
	return rows.reduce((newest, row) => (row.closeMonth > newest ? row.closeMonth : newest), "");
}
