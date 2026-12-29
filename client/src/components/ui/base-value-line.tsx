import { cn } from "@/lib/cn";
import { formatMoney, formatRate, formatShortDate } from "@/lib/format";
import type { BaseValue } from "@/types";

type Props = {
	baseValue: BaseValue | null;
	/** The native currency the rate is quoted in. */
	currency: string;
	className?: string;
};

/** "≈ $9,116.09 · R$5.6691 per $ · Dec 28" under Money in another currency. */
export function BaseValueLine({ baseValue, currency, className }: Props) {
	if (!baseValue) return null;
	const { baseCurrency, converted } = baseValue;
	return (
		<p className={cn("text-xs text-muted-foreground tabular-nums", className)}>
			{converted
				? `≈ ${formatMoney(converted.amount, baseCurrency)} · ${formatRate(converted.rate, currency, baseCurrency)} · ${formatShortDate(converted.publishedOn)}`
				: `No exchange rate into ${baseCurrency}.`}
		</p>
	);
}
