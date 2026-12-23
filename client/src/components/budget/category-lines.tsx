import { PlanLineItem } from "@/components/budget/plan-line-item";
import type { PlanLineMonth } from "@/types";

type Props = {
	categoryName: string;
	lines: PlanLineMonth[];
	currency: string;
	onOpen: (line: PlanLineMonth) => void;
};

/** Only the Category's own line (named after it, no day): the drawer's Planned already says it all. */
function isOnlyOwnLine(lines: PlanLineMonth[], categoryName: string) {
	const [line] = lines;
	return (
		lines.length === 1 &&
		line?.name === categoryName &&
		line.dayOfMonth === null &&
		!line.isRecurring
	);
}

/** A Category's plan lines this month, in its drawer. */
export function CategoryLines({ categoryName, lines, currency, onOpen }: Props) {
	if (lines.length === 0 || isOnlyOwnLine(lines, categoryName)) return null;
	return (
		<section className="mx-4 flex flex-col gap-2">
			<h3 className="text-sm font-medium">Lines this month</h3>
			<ul
				aria-label={`${categoryName} lines`}
				className="flex flex-col rounded-xl border border-border bg-card p-1"
			>
				{lines.map((line) => (
					<PlanLineItem key={line.lineId} line={line} currency={currency} onOpen={onOpen} />
				))}
			</ul>
		</section>
	);
}
