import { Repeat } from "lucide-react";
import { PlanLineItem } from "@/components/budget/plan-line-item";
import { Amount } from "@/components/ui/amount";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatMoney } from "@/lib/format";
import { recurringLinesByDay } from "@/lib/plan-lines";
import type { PlanLineMonth } from "@/types";

type Props = {
	lines: PlanLineMonth[];
	currency: string;
	onOpen: (line: PlanLineMonth) => void;
	onAdd: () => void;
};

/** The Recurring filter: only Recurring lines, by day, with the month's Recurring total. */
export function RecurringLines({ lines, currency, onOpen, onAdd }: Props) {
	const recurring = recurringLinesByDay(lines);
	if (recurring.length === 0) {
		return (
			<EmptyState
				icon={Repeat}
				title="No recurring bills this month"
				description="Mark a line Recurring, or add one the app found in your history."
				action={
					<Button type="button" onClick={onAdd}>
						Add line
					</Button>
				}
			/>
		);
	}
	const total = recurring.reduce((sum, line) => sum + line.planned, 0);
	return (
		<section aria-label="Recurring" className="rounded-xl border border-border bg-card">
			<div className="flex items-center gap-2 px-3 py-3 text-sm font-medium">
				<span className="flex-1">Recurring</span>
				<span className="text-muted-foreground">Total</span>
				<Amount>{formatMoney(total, currency)}</Amount>
			</div>
			<ul className="flex flex-col border-t border-border p-1">
				{recurring.map((line) => (
					<PlanLineItem
						key={line.lineId}
						line={line}
						currency={currency}
						onOpen={onOpen}
						indent="flat"
					/>
				))}
			</ul>
		</section>
	);
}
