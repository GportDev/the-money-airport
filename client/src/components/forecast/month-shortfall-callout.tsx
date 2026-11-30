import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { shortDate } from "@/lib/forecast";
import { formatMoney } from "@/lib/format";
import type { ForecastMonth } from "@/types";

type Props = {
	month: ForecastMonth;
	onSelect: (date: string) => void;
};

/** The month's days that end below the Safety buffer: the first one, how far under, how many. */
export function MonthShortfallCallout({ month, onSelect }: Props) {
	const shortDays = month.series.filter((point) => point.value < month.safetyBuffer);
	const first = shortDays[0];
	if (!first) return null;
	const below = month.safetyBuffer - first.value;
	return (
		<section
			aria-label="Shortfall"
			className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-negative/5 px-4 py-3 text-sm"
		>
			<TriangleAlert aria-hidden className="size-4 text-negative" />
			<p className="text-negative">
				Below the Safety buffer on {shortDate(first.date)} by{" "}
				{formatMoney(below, month.baseCurrency)}
				{shortDays.length > 1 ? ` · ${shortDays.length} days this month` : ""}
			</p>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				className="ml-auto text-negative"
				onClick={() => onSelect(first.date)}
			>
				Show {shortDate(first.date)}
			</Button>
		</section>
	);
}
