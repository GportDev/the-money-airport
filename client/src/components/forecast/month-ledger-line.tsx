import { Amount } from "@/components/ui/amount";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { shortDate } from "@/lib/forecast";
import { formatMoney, formatSignedMoney } from "@/lib/format";
import type { ForecastItemKind, ForecastMonthLine } from "@/types";

type Props = {
	line: ForecastMonthLine;
	currency: string;
	safetyBuffer: number;
	onOpen: (line: ForecastMonthLine) => void;
};

const KIND_LABELS: Record<ForecastItemKind, string> = {
	revenue: "Income",
	fixed: "Bill",
	variable: "Bill",
	savings: "Savings",
	one_off: "One-off",
	card_payment: "Card payment",
	loan_payment: "Loan payment",
	payback: "Payback",
};

/** One in or out of Operating cash and the balance right after it. */
export function MonthLedgerLine({ line, currency, safetyBuffer, onOpen }: Props) {
	const isPlanned = line.source === "plan";
	const dueNote = isPlanned && line.dueDate ? `due ${shortDate(line.dueDate)}` : null;
	const tag = isPlanned ? KIND_LABELS[line.kind] : null;
	const isLate = isPlanned && line.isLate === true;
	const isShort = line.balanceAfter < safetyBuffer;
	const amount = formatSignedMoney(line.amount, currency);
	const balance = formatMoney(line.balanceAfter, currency);
	const label = [
		line.name,
		isPlanned ? `Planned ${tag}` : null,
		isLate ? "Late" : null,
		dueNote,
		!isPlanned && line.isPending ? "Pending" : null,
		amount,
		`balance after ${balance}`,
	]
		.filter(Boolean)
		.join(", ");

	return (
		<li data-source={line.source}>
			<button
				type="button"
				onClick={() => onOpen(line)}
				aria-label={label}
				className="grid w-full grid-cols-[1fr_auto_auto] items-center gap-3 rounded-lg px-3 py-2 text-left text-sm row-hover sm:grid-cols-[1fr_auto_8rem]"
			>
				<span className="flex min-w-0 items-center gap-2">
					<span className={cn("truncate", isPlanned && "text-muted-foreground")}>{line.name}</span>
					{tag ? <Badge tone={line.amount > 0 ? "positive" : "neutral"}>{tag}</Badge> : null}
					{isLate ? <Badge tone="negative">Late</Badge> : null}
					{!isPlanned && line.isPending ? <Badge>Pending</Badge> : null}
					{dueNote ? (
						<span className="shrink-0 text-xs text-muted-foreground">{dueNote}</span>
					) : null}
				</span>
				<Amount className={cn(line.amount > 0 && "text-positive", isPlanned && "opacity-70")}>
					{amount}
				</Amount>
				<Amount className={cn("text-right", isShort ? "text-negative" : "text-muted-foreground")}>
					{balance}
				</Amount>
			</button>
		</li>
	);
}
