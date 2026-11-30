import { Banknote } from "lucide-react";
import { useState } from "react";
import { PlanTransferDialog } from "@/components/forecast/plan-transfer-dialog";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import type { ForecastMonth, RemittanceEstimate } from "@/types";

type Props = {
	month: ForecastMonth;
	remittance: RemittanceEstimate;
};

const BPS_PER_PERCENT = 100;

/** "Send about $723 to cover R$3,945.29": the dollars that keep this currency's month afloat. */
export function RemittanceCallout({ month, remittance }: Props) {
	const [isOpen, setOpen] = useState(false);
	const base = month.baseCurrency;
	const fees = `fees ${formatMoney(remittance.fixedFee, base)} + ${remittance.feeBps / BPS_PER_PERCENT}%`;
	return (
		<section
			aria-label="Cover from dollars"
			className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-primary/5 px-4 py-3 text-sm"
		>
			<Banknote aria-hidden className="size-4 text-primary" />
			<p>
				Send about {formatMoney(remittance.send, base)} to cover{" "}
				{formatMoney(remittance.short, month.currency)}{" "}
				<span className="text-muted-foreground">
					({remittance.rate.toFixed(2)} {month.currency} per {base}, {fees}) · estimate
				</span>
			</p>
			<Button
				type="button"
				variant="outline"
				size="sm"
				className="ml-auto"
				onClick={() => setOpen(true)}
			>
				Plan transfer
			</Button>
			<PlanTransferDialog
				open={isOpen}
				onOpenChange={setOpen}
				currency={month.currency}
				baseCurrency={base}
				remittance={remittance}
			/>
		</section>
	);
}
