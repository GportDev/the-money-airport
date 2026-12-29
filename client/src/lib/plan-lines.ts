import { formatMoney } from "@/lib/format";
import type { BudgetMonth, Category, PlanGroup, PlanLineMonth } from "@/types";

const SAVINGS_TRANSFER = "Savings Transfer";

/** The Budget group a Category files its lines under, as the server decides it. */
export function groupOfCategory(
	category: Pick<Category, "kind" | "name" | "budgetGroup">,
): PlanGroup {
	if (category.kind === "income") return "income";
	if (category.kind === "transfer" || category.name === SAVINGS_TRANSFER) return "savings";
	return category.budgetGroup ?? "flexible";
}

/** What the line plans, in its own currency when that has no rate into Base. */
export function plannedLabel(line: PlanLineMonth, currency: string) {
	return line.unconverted
		? formatMoney(line.unconverted.amount, line.unconverted.currency)
		: formatMoney(line.planned, currency);
}

/** Every currency a budget month leaves out: from its Actuals, and from lines with no Category. */
export function omittedFromBudget(month: BudgetMonth, lines: PlanLineMonth[]) {
	const fromLines = lines.flatMap((line) => line.unconverted?.currency ?? []);
	return [...new Set([...month.omittedCurrencies, ...fromLines])].sort();
}

/** "Paid", "Late", "Upcoming", or "$150 of $400 spent". */
export function lineStatusLabel(line: PlanLineMonth, currency: string) {
	if (line.status === "paid") return "Paid";
	if (line.status === "late") return "Late";
	if (line.status === "upcoming") return "Upcoming";
	const verb = line.group === "income" ? "received" : "spent";
	return `${formatMoney(line.actual, currency)} of ${plannedLabel(line, currency)} ${verb}`;
}

/** "10th" for a day of month. */
export function ordinalDay(day: number) {
	const tens = day % 100;
	if (tens >= 11 && tens <= 13) return `${day}th`;
	const suffix = { 1: "st", 2: "nd", 3: "rd" }[day % 10] ?? "th";
	return `${day}${suffix}`;
}

/** Recurring lines by day of month (weekly ones, with no day, last). */
export function recurringLinesByDay(lines: PlanLineMonth[]) {
	return lines
		.filter((line) => line.isRecurring)
		.sort((a, b) => (a.dayOfMonth ?? 99) - (b.dayOfMonth ?? 99) || a.name.localeCompare(b.name));
}
