import { CreditCard } from "lucide-react";
import { Sparkline } from "@/components/accounts/sparkline";
import { Amount } from "@/components/ui/amount";
import { formatMoney } from "@/lib/format";
import type { ForecastRow } from "@/types";

type Props = {
	row: ForecastRow;
	currency: string;
	/** Name of the card that pays this row, if any. */
	cardName: string | null;
	/** Name of the Fund a savings row grows, if any. */
	fundName: string | null;
	onOpen: (row: ForecastRow) => void;
};

/** "Jan 2027" for a `YYYY-MM` month. */
function monthYear(month: string) {
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		year: "numeric",
		timeZone: "UTC",
	}).format(new Date(`${month}-01T00:00:00Z`));
}

export function ForecastRowItem({ row, currency, cardName, fundName, onOpen }: Props) {
	return (
		<li>
			<button
				type="button"
				onClick={() => onOpen(row)}
				className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm row-hover"
			>
				<span className="flex min-w-0 flex-1 flex-col">
					<span className="truncate font-medium">{row.name}</span>
					{row.installments ? (
						<span className="truncate text-xs text-muted-foreground">
							{row.installments.count} installments · ends {monthYear(row.installments.lastMonth)}
						</span>
					) : null}
					{row.countedInDebt ? (
						<span className="truncate text-xs text-muted-foreground">Counted in Debt</span>
					) : null}
					{cardName || fundName ? (
						<span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
							{cardName ? <CreditCard aria-hidden className="size-3" /> : null}
							{cardName ?? fundName}
						</span>
					) : null}
				</span>
				<span aria-hidden className="hidden sm:block">
					<Sparkline points={row.sparkline.map((value) => ({ value }))} width={96} height={20} />
				</span>
				<Amount className="w-32 text-right text-muted-foreground">
					{row.unconverted
						? formatMoney(row.unconverted.typicalMonthly, row.unconverted.currency)
						: formatMoney(row.typicalMonthly, currency)}
					/mo
				</Amount>
			</button>
		</li>
	);
}
