import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { usePlanRemittance } from "@/hooks/use-forecast";
import { centsToMajorUnits, majorUnitsToCents } from "@/lib/format";
import type { RemittanceEstimate } from "@/types";

type Props = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	currency: string;
	baseCurrency: string;
	remittance: RemittanceEstimate;
};

/** Puts the transfer in both ledgers: Base out on the send date, the other currency in on arrival. */
export function PlanTransferDialog({
	open,
	onOpenChange,
	currency,
	baseCurrency,
	remittance,
}: Props) {
	const plan = usePlanRemittance();
	const [send, setSend] = useState(centsToMajorUnits(remittance.send));
	const [sendDate, setSendDate] = useState(remittance.sendDate);
	const [arrivalDate, setArrivalDate] = useState(remittance.arrivalDate);

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		const cents = majorUnitsToCents(send);
		if (!(cents > 0) || arrivalDate < sendDate) {
			toast.error("Enter an amount above 0 and an arrival on or after the send date");
			return;
		}
		try {
			await plan.mutateAsync({ currency, send: cents, sendDate, arrivalDate });
			toast.success("Transfer planned");
			onOpenChange(false);
		} catch (_error) {
			toast.error("Could not plan the transfer");
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Plan transfer</DialogTitle>
					<DialogDescription>
						{baseCurrency} leaves Operating cash on the send date; {currency} arrives on the arrival
						date.
					</DialogDescription>
				</DialogHeader>
				<form className="flex flex-col gap-3 text-sm" onSubmit={onSubmit}>
					<label className="flex flex-col gap-1" htmlFor="transfer-send">
						Amount to send ({baseCurrency})
						<Input
							id="transfer-send"
							type="number"
							inputMode="decimal"
							min="0"
							step="0.01"
							value={send}
							onChange={(event) => setSend(event.target.value)}
						/>
					</label>
					<div className="grid grid-cols-2 gap-3">
						<label className="flex flex-col gap-1" htmlFor="transfer-send-date">
							Send date
							<Input
								id="transfer-send-date"
								type="date"
								value={sendDate}
								onChange={(event) => setSendDate(event.target.value)}
							/>
						</label>
						<label className="flex flex-col gap-1" htmlFor="transfer-arrival-date">
							Arrival date
							<Input
								id="transfer-arrival-date"
								type="date"
								value={arrivalDate}
								onChange={(event) => setArrivalDate(event.target.value)}
							/>
						</label>
					</div>
					<Button type="submit" className="self-end" disabled={plan.isPending}>
						Plan it
					</Button>
				</form>
			</DialogContent>
		</Dialog>
	);
}
