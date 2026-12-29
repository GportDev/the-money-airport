import { CalendarRange } from "lucide-react";
import type { TransactionDetail } from "@/types";

type Props = {
	parcela: TransactionDetail["parcela"];
};

/** Says which part of a purchase this is, when the bank bills each part on its own. */
export function TransactionParcela({ parcela }: Props) {
	if (!parcela) return null;
	return (
		<p className="flex items-center gap-2 px-4 text-sm text-muted-foreground">
			<CalendarRange aria-hidden className="size-4" />
			Parcela {parcela.number} of {parcela.count}
		</p>
	);
}
