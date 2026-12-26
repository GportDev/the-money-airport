import { Amount } from "@/components/ui/amount";
import { formatMoney } from "@/lib/format";

type Props = { actual: number; personActual?: number; currency: string };

/** The household's actual, or one person's part of it with the household's in muted text. */
export function BudgetActual({ actual, personActual, currency }: Props) {
	if (personActual === undefined) {
		return <Amount className="text-muted-foreground">{formatMoney(actual, currency)}</Amount>;
	}
	return (
		<span className="flex flex-col">
			<Amount>{formatMoney(personActual, currency)}</Amount>{" "}
			<span className="text-xs font-normal text-muted-foreground">
				of <Amount>{formatMoney(actual, currency)}</Amount> household
			</span>
		</span>
	);
}
