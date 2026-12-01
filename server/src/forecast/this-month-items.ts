import { addDays, lastDayOf } from "./dates";
import { installmentNumber } from "./installments";
import type { LineStatus } from "./line-status";
import { installmentName, type PlanItem, type PlanRow, planRowItem, rowDate } from "./projection";

export type ThisMonthStatus = { status: LineStatus; remaining: number; dueDate: string | null };

const MONTH_NAMES = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];
const MONDAY = 1;

/**
 * This month after today, from each line's status (CAP-101): Paid projects nothing, Late lands
 * tomorrow tagged Late, Upcoming lands on its day for what is left, and a no-day line's
 * remainder spreads evenly over the month's remaining weeks.
 */
export function thisMonthItems(
	rows: PlanRow[],
	statuses: Map<string, ThisMonthStatus>,
	today: string,
	through: string,
): PlanItem[] {
	const month = today.slice(0, 7);
	const tomorrow = addDays(today, 1);
	const items: PlanItem[] = [];
	for (const row of rows) {
		const status = statuses.get(row.id);
		if (!status || status.remaining <= 0) continue;
		const number = row.installments ? installmentNumber(row.installments, month) : undefined;
		if (number === null) continue;
		const name = installmentName(row, number);
		if (status.status === "spending") {
			items.push(...weeklyItems(row, status.remaining, name, tomorrow, month));
			continue;
		}
		const due = status.dueDate ?? rowDate(row, month);
		const date = due > today ? due : tomorrow;
		const item = planRowItem(row, date, status.remaining, name);
		items.push(status.status === "late" ? { ...item, isLate: true } : item);
	}
	return items.filter((item) => item.date <= through).sort((a, b) => a.date.localeCompare(b.date));
}

/** One item per remaining week of `month`, on the week's first day left, "· week of Dec 8". */
function weeklyItems(row: PlanRow, remaining: number, name: string, from: string, month: string) {
	const starts = weekStarts(from, month);
	let left = remaining;
	return starts.map((date, index) => {
		const amount = index === starts.length - 1 ? left : Math.round(remaining / starts.length);
		left -= amount;
		return planRowItem(row, date, amount, `${name} · week of ${shortDate(date)}`);
	});
}

function weekStarts(from: string, month: string) {
	const end = `${month}-${String(lastDayOf(month)).padStart(2, "0")}`;
	const starts: string[] = [];
	for (let date = from; date <= end; date = addDays(date, 1)) {
		const isMonday = new Date(`${date}T00:00:00Z`).getUTCDay() === MONDAY;
		if (date === from || isMonday) starts.push(date);
	}
	return starts;
}

function shortDate(date: string) {
	return `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
}
