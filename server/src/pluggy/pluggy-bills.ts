import { addMonths } from "../debt/months";
import { dayInMonth } from "../liabilities/loan-terms.service";
import { toCents } from "./pluggy-account-snapshot";
import type { PluggyBill } from "./pluggy-answers";
import { billDate } from "./pluggy-dates";

export type BillStatement = {
	periodEnd: string;
	statementBalance: number;
	minimumPayment: number | null;
	dueDate: string;
};

/**
 * Closed bills as Statements, oldest first. `closeDay` is the User's, for a bank that does not say
 * when a bill closed; with neither, that bill is left out.
 */
export function statementsOf(bills: PluggyBill[], closeDay: number | null, today: string) {
	return bills
		.flatMap((bill): BillStatement[] => {
			const dueDate = billDate(bill.dueDate);
			const periodEnd = bill.billClosingDate
				? billDate(bill.billClosingDate)
				: closeDay && closeBefore(dueDate, closeDay);
			if (!periodEnd || periodEnd > today) return [];
			return [
				{
					periodEnd,
					dueDate,
					statementBalance: toCents(bill.totalAmount),
					minimumPayment:
						bill.minimumPaymentAmount == null ? null : toCents(bill.minimumPaymentAmount),
				},
			];
		})
		.sort((a, b) => a.periodEnd.localeCompare(b.periodEnd));
}

/** The newest day the bank itself said a bill closed, or null when it never does. */
export function closeDayFromBank(bills: PluggyBill[]) {
	const closes = bills.flatMap((bill) =>
		bill.billClosingDate ? [billDate(bill.billClosingDate)] : [],
	);
	return dayOfNewest(closes);
}

export function dueDayFromBank(bills: PluggyBill[], balanceDueDate: string | null | undefined) {
	const dues = bills.map((bill) => billDate(bill.dueDate));
	return dayOfNewest(dues) ?? dayOfNewest(balanceDueDate ? [billDate(balanceDueDate)] : []);
}

function dayOfNewest(dates: string[]) {
	const newest = [...dates].sort().at(-1);
	return newest ? Number(newest.slice(8, 10)) : null;
}

/** The last `closeDay` before a bill is due. */
function closeBefore(dueDate: string, closeDay: number) {
	const sameMonth = dayInMonth(dueDate.slice(0, 7), closeDay);
	return sameMonth < dueDate
		? sameMonth
		: dayInMonth(addMonths(`${dueDate.slice(0, 7)}-01`, -1).slice(0, 7), closeDay);
}
