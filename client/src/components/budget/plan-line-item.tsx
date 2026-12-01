import { cva, type VariantProps } from "class-variance-authority";
import { Repeat } from "lucide-react";
import { PlanLineStatusBadge } from "@/components/budget/plan-line-status-badge";
import { Amount } from "@/components/ui/amount";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/format";
import { lineStatusLabel, ordinalDay } from "@/lib/plan-lines";
import { cadenceLabel } from "@/lib/recurring";
import type { PlanLineMonth } from "@/types";

const lineVariants = cva(
	"flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-left text-sm row-hover",
	{
		variants: {
			indent: {
				/** Under its Category row. */
				nested: "pl-12",
				/** In a flat list, such as the Recurring filter. */
				flat: "",
			},
		},
		defaultVariants: { indent: "nested" },
	},
);

type Props = VariantProps<typeof lineVariants> & {
	line: PlanLineMonth;
	currency: string;
	onOpen: (line: PlanLineMonth) => void;
};

/** One plan line: its name, day, Recurring label, planned amount, and status this month. */
export function PlanLineItem({ line, currency, onOpen, indent }: Props) {
	const day = line.dayOfMonth ? ordinalDay(line.dayOfMonth) : null;
	const label = [
		line.name,
		day ? `on the ${day}` : null,
		line.isRecurring ? "Recurring" : null,
		formatMoney(line.planned, currency),
		lineStatusLabel(line, currency),
	]
		.filter(Boolean)
		.join(", ");
	return (
		<li>
			<button
				type="button"
				aria-label={label}
				onClick={() => onOpen(line)}
				className={lineVariants({ indent })}
			>
				<span className="flex min-w-0 flex-1 items-center gap-2">
					<span className="truncate">{line.name}</span>
					{day ? <span className="shrink-0 text-xs text-muted-foreground">{day}</span> : null}
					{line.isRecurring ? (
						<Badge tone="accent">
							<Repeat aria-hidden className="size-3" />
							{line.cadence ? cadenceLabel(line.cadence) : "Recurring"}
						</Badge>
					) : null}
				</span>
				<PlanLineStatusBadge line={line} currency={currency} />
				<Amount className="w-24 text-right text-muted-foreground">
					{formatMoney(line.planned, currency)}
				</Amount>
			</button>
		</li>
	);
}
