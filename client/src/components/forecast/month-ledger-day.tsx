import { useId } from "react";
import { MonthLedgerLine } from "@/components/forecast/month-ledger-line";
import { Amount } from "@/components/ui/amount";
import { cn } from "@/lib/cn";
import { formatLongDate, formatSignedMoney } from "@/lib/format";
import type { ForecastMonthDay, ForecastMonthLine } from "@/types";

type Props = {
	day: ForecastMonthDay;
	currency: string;
	safetyBuffer: number;
	isHighlighted: boolean;
	onOpenLine: (line: ForecastMonthLine) => void;
};

/** A date's header (date and net) over its lines, each with its running balance. */
export function MonthLedgerDay({ day, currency, safetyBuffer, isHighlighted, onOpenLine }: Props) {
	const headingId = useId();
	return (
		<section
			id={`ledger-day-${day.date}`}
			aria-labelledby={headingId}
			data-highlighted={isHighlighted || undefined}
			className={cn(
				"scroll-mt-24 rounded-xl transition-colors duration-700",
				isHighlighted && "bg-primary/5",
			)}
		>
			<header className="flex items-baseline justify-between gap-3 border-b border-border px-3 pt-3 pb-1.5 text-sm">
				<h3 id={headingId} className="font-medium">
					{formatLongDate(day.date)}
				</h3>
				<Amount className="text-muted-foreground">{formatSignedMoney(day.net, currency)}</Amount>
			</header>
			<ul className="py-1">
				{day.lines.map((line) => (
					<MonthLedgerLine
						key={
							line.source === "transaction"
								? line.transactionId
								: `${line.kind}-${line.sourceId ?? line.name}`
						}
						line={line}
						currency={currency}
						safetyBuffer={safetyBuffer}
						onOpen={onOpenLine}
					/>
				))}
			</ul>
		</section>
	);
}
