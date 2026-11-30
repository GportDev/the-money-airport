import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUpdateSettings } from "@/hooks/use-dashboard";
import { centsToMajorUnits, majorUnitsToCents } from "@/lib/format";
import type { UserSettings } from "@/types";

type Props = {
	settings: UserSettings;
};

const BPS_PER_PERCENT = 100;
const MAX_PERCENT = 100;

/** What sending Money to another currency costs: a fixed fee plus a percent of each transfer. */
export function RemittanceCostForm({ settings }: Props) {
	const update = useUpdateSettings();
	const [fixed, setFixed] = useState(centsToMajorUnits(settings.remittanceFixedFee));
	const [percent, setPercent] = useState(String(settings.remittanceFeeBps / BPS_PER_PERCENT));

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		const fixedCents = majorUnitsToCents(fixed);
		const percentNumber = Number(percent);
		if (
			!Number.isFinite(fixedCents) ||
			fixedCents < 0 ||
			!Number.isFinite(percentNumber) ||
			percentNumber < 0 ||
			percentNumber > MAX_PERCENT
		) {
			toast.error("Fees are 0 or more, and the percent at most 100");
			return;
		}
		try {
			await update.mutateAsync({
				remittanceFixedFee: fixedCents,
				remittanceFeeBps: Math.round(percentNumber * BPS_PER_PERCENT),
			});
			toast.success("Remittance cost saved");
		} catch (_error) {
			toast.error("Could not save the remittance cost");
		}
	}

	return (
		<form className="flex flex-wrap items-end gap-3 text-sm" onSubmit={onSubmit}>
			<label className="flex flex-col gap-1" htmlFor="remittance-fixed">
				Remittance fee ({settings.currency})
				<Input
					id="remittance-fixed"
					className="w-28"
					type="number"
					inputMode="decimal"
					min="0"
					step="0.01"
					value={fixed}
					onChange={(event) => setFixed(event.target.value)}
				/>
			</label>
			<label className="flex flex-col gap-1" htmlFor="remittance-percent">
				Remittance fee (%)
				<Input
					id="remittance-percent"
					className="w-24"
					type="number"
					inputMode="decimal"
					min="0"
					max={MAX_PERCENT}
					step="0.01"
					value={percent}
					onChange={(event) => setPercent(event.target.value)}
				/>
			</label>
			<Button variant="outline" type="submit" disabled={update.isPending}>
				Save remittance cost
			</Button>
		</form>
	);
}
