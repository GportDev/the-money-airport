import { ArrowLeftRight } from "lucide-react";
import { formatSignedMoney } from "@/lib/format";
import type { TransactionDetail } from "@/types";

type Props = {
	transaction: TransactionDetail;
};

const RATE_DECIMALS = 4;

/** The other side of a transfer between currencies and the rate the User actually got. */
export function LinkedTransfer({ transaction }: Props) {
	const linked = transaction.linkedTransfer;
	if (!linked) return null;
	const [sentCurrency, receivedCurrency] =
		transaction.amount < 0
			? [transaction.isoCurrencyCode, linked.isoCurrencyCode]
			: [linked.isoCurrencyCode, transaction.isoCurrencyCode];
	return (
		<p className="flex items-center gap-2 px-4 text-sm text-muted-foreground">
			<ArrowLeftRight aria-hidden className="size-4" />
			Transfer with {formatSignedMoney(linked.amount, linked.isoCurrencyCode)} ·{" "}
			{linked.effectiveRate.toFixed(RATE_DECIMALS)} {receivedCurrency} per {sentCurrency}
		</p>
	);
}
