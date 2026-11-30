import { monthFromIndex, monthIndex } from "../forecast/installments";

type Plan = { count: number; firstMonth: string; installmentAmount: number; total: number };

/** What each Statement close month bills; the last installment takes what is left of the total. */
export function scheduleOf(plan: Plan) {
	const first = monthIndex(plan.firstMonth);
	return Array.from({ length: plan.count }, (_, index) => ({
		month: monthFromIndex(first + index),
		amount:
			index === plan.count - 1
				? Math.max(0, plan.total - plan.installmentAmount * (plan.count - 1))
				: plan.installmentAmount,
	}));
}

/** 1 before the plan starts, `count` after it ends. */
export function currentNumber(plan: Plan, month: string) {
	const number = monthIndex(month) - monthIndex(plan.firstMonth) + 1;
	return Math.min(plan.count, Math.max(1, number));
}

/** Not yet billed after the Statement that closes in `month`. */
export function leftAfter(plan: Plan, month: string) {
	return scheduleOf(plan)
		.filter((entry) => entry.month > month)
		.reduce((sum, entry) => sum + entry.amount, 0);
}
