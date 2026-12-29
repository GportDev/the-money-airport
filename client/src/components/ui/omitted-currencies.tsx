import { cn } from "@/lib/cn";

type Props = {
	currencies: string[];
	baseCurrency: string;
	className?: string;
};

/** Names the currencies a screen could not convert, or nothing when it converted them all. */
export function OmittedCurrencies({ currencies, baseCurrency, className }: Props) {
	if (currencies.length === 0) return null;
	return (
		<output
			className={cn("block rounded-md border border-border bg-muted px-3 py-2 text-sm", className)}
		>
			Left out of totals (no exchange rate into {baseCurrency}): {currencies.join(", ")}.
		</output>
	);
}
