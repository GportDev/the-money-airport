import { Amount } from "@/components/ui/amount";
import { useCardInstallments } from "@/hooks/use-installments";
import { formatMoney } from "@/lib/format";
import { monthYearLabel } from "@/lib/installments";

type Props = {
	bankAccountId: string;
};

/** The card's open installment plans and what they still owe after this month's Statement. */
export function CardInstallments({ bankAccountId }: Props) {
	const plans = useCardInstallments(bankAccountId);
	const list = plans.data ?? [];
	if (plans.isError) {
		return <p className="text-sm text-negative">Could not load installment plans.</p>;
	}
	if (list.length === 0) return null;
	const currency = list[0]?.isoCurrencyCode ?? "USD";
	const owed = list.reduce((sum, plan) => sum + plan.left, 0);
	return (
		<section aria-label="Installments" className="flex flex-col gap-2 text-sm">
			<div className="flex items-baseline justify-between">
				<h3 className="font-medium">Installments</h3>
				<span className="text-xs text-muted-foreground">
					<Amount>{formatMoney(owed, currency)}</Amount> still to bill
				</span>
			</div>
			<ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
				{list.map((plan) => (
					<li
						key={plan.transactionId}
						className="flex items-center justify-between gap-3 px-3 py-2"
					>
						<span className="flex min-w-0 flex-col">
							<span className="truncate">{plan.name}</span>
							<span className="text-xs text-muted-foreground">
								{plan.number}/{plan.count} · ends {monthYearLabel(plan.lastMonth)}
							</span>
						</span>
						<span className="flex flex-col items-end">
							<Amount>{formatMoney(plan.installmentAmount, plan.isoCurrencyCode)}/mo</Amount>
							<Amount className="text-xs text-muted-foreground">
								{formatMoney(plan.left, plan.isoCurrencyCode)} left
							</Amount>
						</span>
					</li>
				))}
			</ul>
		</section>
	);
}
