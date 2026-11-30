import { CalendarX } from "lucide-react";
import { Link } from "react-router";
import type { ForecastMonth } from "@/types";

type Props = {
	cards: ForecastMonth["cardsMissingDueDate"];
};

/** Cards that owe Money but have no due date, so their payment is not in the plan. */
export function MissingDueDateNotice({ cards }: Props) {
	if (cards.length === 0) return null;
	return (
		<ul aria-label="Cards missing a due date" className="flex flex-col gap-1">
			{cards.map((card) => (
				<li
					key={card.bankAccountId}
					className="flex items-center gap-2 rounded-xl border border-border bg-warning/5 px-4 py-2.5 text-sm"
				>
					<CalendarX aria-hidden className="size-4 text-warning" />
					<Link to="/accounts" className="underline-offset-2 hover:underline">
						Set a due date for {card.name} to see its payment
					</Link>
				</li>
			))}
		</ul>
	);
}
