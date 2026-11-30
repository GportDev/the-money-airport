import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSetInstallmentPlan } from "@/hooks/use-installments";
import { centsToMajorUnits, majorUnitsToCents } from "@/lib/format";
import type { TransactionDetail } from "@/types";

type Props = {
	transaction: TransactionDetail;
	onClose: () => void;
};

const MIN_INSTALLMENTS = 2;
const MAX_INSTALLMENTS = 60;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Splits a card purchase across N Statements; the amount defaults to the purchase ÷ N. */
export function InstallmentPlanForm({ transaction, onClose }: Props) {
	const save = useSetInstallmentPlan();
	const plan = transaction.installment;
	const [count, setCount] = useState(plan ? String(plan.count) : "");
	const [firstMonth, setFirstMonth] = useState(plan?.firstMonth ?? transaction.date.slice(0, 7));
	const [amount, setAmount] = useState(plan ? centsToMajorUnits(plan.installmentAmount) : "");
	const [error, setError] = useState<string | null>(null);

	function problem() {
		const number = Number(count);
		if (!Number.isInteger(number) || number < MIN_INSTALLMENTS || number > MAX_INSTALLMENTS) {
			return `Installments are ${MIN_INSTALLMENTS} to ${MAX_INSTALLMENTS}.`;
		}
		if (!MONTH_PATTERN.test(firstMonth)) return "Pick the Statement month of the first one.";
		if (amount.trim() !== "" && !(majorUnitsToCents(amount) > 0)) return "Amount is above 0.";
		return null;
	}

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		const found = problem();
		setError(found);
		if (found) return;
		try {
			await save.mutateAsync({
				transactionId: transaction.id,
				count: Number(count),
				firstMonth,
				...(amount.trim() === "" ? {} : { installmentAmount: majorUnitsToCents(amount) }),
			});
			toast.success("Installment plan saved");
			onClose();
		} catch (caught) {
			toast.error(
				caught instanceof ApiError && caught.apiMessage
					? caught.apiMessage
					: "Could not save the installment plan",
			);
		}
	}

	return (
		<form
			aria-label="Installment plan"
			className="flex flex-col gap-3 rounded-lg border border-border p-3 text-sm"
			onSubmit={onSubmit}
		>
			<div className="grid grid-cols-2 gap-3">
				<label className="flex flex-col gap-1" htmlFor="installment-count">
					Number of installments
					<Input
						id="installment-count"
						type="number"
						min={MIN_INSTALLMENTS}
						max={MAX_INSTALLMENTS}
						value={count}
						onChange={(event) => setCount(event.target.value)}
					/>
				</label>
				<label className="flex flex-col gap-1" htmlFor="installment-first">
					First Statement
					<Input
						id="installment-first"
						type="month"
						value={firstMonth}
						onChange={(event) => setFirstMonth(event.target.value)}
					/>
				</label>
				<label className="col-span-2 flex flex-col gap-1" htmlFor="installment-amount">
					Per installment (optional)
					<Input
						id="installment-amount"
						type="number"
						inputMode="decimal"
						min="0"
						step="0.01"
						placeholder="Purchase ÷ installments"
						value={amount}
						onChange={(event) => setAmount(event.target.value)}
					/>
				</label>
			</div>
			{error ? (
				<p role="alert" className="text-negative">
					{error}
				</p>
			) : null}
			<div className="flex gap-2">
				<Button type="submit" size="sm" disabled={save.isPending}>
					Save plan
				</Button>
				<Button type="button" size="sm" variant="ghost" onClick={onClose}>
					Cancel
				</Button>
			</div>
		</form>
	);
}
