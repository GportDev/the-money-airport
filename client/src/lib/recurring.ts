import type { Cadence } from "@/types";

export const CADENCE_OPTIONS: { value: Cadence; label: string }[] = [
	{ value: "weekly", label: "Weekly" },
	{ value: "monthly", label: "Monthly" },
	{ value: "yearly", label: "Yearly" },
];

const CADENCE_LABELS: Record<Cadence, string> = {
	weekly: "Every week",
	monthly: "Every month",
	yearly: "Every year",
};

export function cadenceLabel(cadence: Cadence) {
	return CADENCE_LABELS[cadence];
}

/** "today", "tomorrow", "in 15 days", or "3 days overdue". */
export function countdownLabel(daysUntil: number) {
	if (daysUntil === 0) return "today";
	if (daysUntil === 1) return "tomorrow";
	if (daysUntil > 1) return `in ${daysUntil} days`;
	const overdue = -daysUntil;
	return `${overdue} ${overdue === 1 ? "day" : "days"} overdue`;
}
