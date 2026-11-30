import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useSetRowInstallments } from "@/hooks/use-forecast";
import type { ForecastRow } from "@/types";

type Props = {
	row: ForecastRow;
};

const MAX_INSTALLMENTS = 600;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Turns a plan row into a fixed run of monthly installments ("Car 32/33") that ends on its own. */
export function InstallmentsFields({ row }: Props) {
	const save = useSetRowInstallments();
	const [isOn, setOn] = useState(row.installments !== null);
	const [count, setCount] = useState(row.installments ? String(row.installments.count) : "");
	const [firstMonth, setFirstMonth] = useState(row.installments?.firstMonth ?? "");
	const [error, setError] = useState<string | null>(null);

	function problem() {
		const number = Number(count);
		if (!Number.isInteger(number) || number < 1 || number > MAX_INSTALLMENTS) {
			return `Installments are 1 to ${MAX_INSTALLMENTS}.`;
		}
		if (!MONTH_PATTERN.test(firstMonth)) return "Pick the month of the first installment.";
		return null;
	}

	async function onSave() {
		const found = isOn ? problem() : null;
		setError(found);
		if (found) return;
		try {
			await save.mutateAsync({
				id: row.id,
				installments: isOn ? { count: Number(count), firstMonth } : null,
			});
			toast.success(isOn ? "Installments saved" : "Installments removed");
		} catch (_error) {
			toast.error("Could not save installments");
		}
	}

	return (
		<fieldset className="flex flex-col gap-3 rounded-lg border border-border p-3 text-sm">
			<label className="flex items-center gap-2" htmlFor="row-installments">
				<Checkbox
					id="row-installments"
					checked={isOn}
					onCheckedChange={(checked) => setOn(checked === true)}
				/>
				Installments
			</label>
			{isOn ? (
				<div className="grid grid-cols-2 gap-3">
					<label className="flex flex-col gap-1" htmlFor="row-installment-count">
						Number of installments
						<Input
							id="row-installment-count"
							type="number"
							min="1"
							max={MAX_INSTALLMENTS}
							value={count}
							onChange={(event) => setCount(event.target.value)}
						/>
					</label>
					<label className="flex flex-col gap-1" htmlFor="row-installment-first">
						First installment month
						<Input
							id="row-installment-first"
							type="month"
							value={firstMonth}
							onChange={(event) => setFirstMonth(event.target.value)}
						/>
					</label>
				</div>
			) : null}
			{isOn ? (
				<p className="text-xs text-muted-foreground">
					Plan amounts after the last installment are cleared.
				</p>
			) : null}
			{error ? (
				<p role="alert" className="text-negative">
					{error}
				</p>
			) : null}
			<Button
				type="button"
				variant="outline"
				size="sm"
				className="self-start"
				disabled={save.isPending}
				onClick={() => void onSave()}
			>
				Apply installments
			</Button>
		</fieldset>
	);
}
