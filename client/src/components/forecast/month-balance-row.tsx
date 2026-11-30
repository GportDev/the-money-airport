import { Amount } from "@/components/ui/amount";
import { formatMoney } from "@/lib/format";

type Props = {
	label: string;
	cents: number;
	currency: string;
};

/** The ledger's first and last row: where the month starts and where it ends. */
export function MonthBalanceRow({ label, cents, currency }: Props) {
	return (
		<p className="flex items-baseline justify-between gap-3 rounded-lg bg-foreground/[0.03] px-3 py-2 text-sm font-medium">
			<span>{label}</span>
			<Amount>{formatMoney(cents, currency)}</Amount>
		</p>
	);
}
