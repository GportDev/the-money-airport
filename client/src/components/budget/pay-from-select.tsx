import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useAccounts } from "@/hooks/use-accounts";

/** Radix Select needs a non-empty value; this one stands for Operating cash (null). */
const OPERATING_CASH = "operating-cash";
/** Plan lines are paid from cash or put on a card. */
const PAYABLE_GROUPS = new Set(["cash", "credit"]);

type Props = { value: string | null; onChange: (bankAccountId: string | null) => void };

export function PayFromSelect({ value, onChange }: Props) {
	const accounts = useAccounts();
	const options = (accounts.data ?? []).filter(
		(account) => !account.isHidden && PAYABLE_GROUPS.has(account.displayGroup),
	);
	return (
		<div className="flex flex-col gap-1 text-sm">
			<label htmlFor="plan-line-pay-from">Paid from</label>
			<Select
				value={value ?? OPERATING_CASH}
				onValueChange={(next) => onChange(next === OPERATING_CASH ? null : next)}
			>
				<SelectTrigger id="plan-line-pay-from">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={OPERATING_CASH}>Operating cash</SelectItem>
					{options.map((account) => (
						<SelectItem key={account.id} value={account.id}>
							{account.name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}
