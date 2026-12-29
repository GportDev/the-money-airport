import { Amount } from "@/components/ui/amount";
import { Segmented } from "@/components/ui/segmented";
import { formatMoney } from "@/lib/format";
import type { FoundBankAccounts } from "@/types";

type Props = {
	account: FoundBankAccounts["accounts"][number];
	isAdded: boolean;
	onChange: (isAdded: boolean) => void;
};

const TYPE_LABELS = {
	checking: "Checking",
	savings: "Savings",
	credit: "Credit card",
	investment: "Investments",
};
const CHOICES = [
	{ value: "add", label: "Add" },
	{ value: "skip", label: "Skip" },
] as const;

/** One account Pluggy found, with the choice to add or skip it. */
export function FoundAccountRow({ account, isAdded, onChange }: Props) {
	return (
		<li className="flex items-center gap-3 px-3 py-2 text-sm">
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="truncate">{account.name}</span>
				<span className="text-xs text-muted-foreground">
					{TYPE_LABELS[account.type]}
					{account.mask ? ` · …${account.mask}` : ""} ·{" "}
					<Amount>{formatMoney(account.currentBalance, account.isoCurrencyCode)}</Amount>
				</span>
			</span>
			<Segmented
				size="sm"
				aria-label={`${account.name}: add or skip`}
				value={isAdded ? "add" : "skip"}
				options={CHOICES}
				onValueChange={(choice) => onChange(choice === "add")}
			/>
		</li>
	);
}
