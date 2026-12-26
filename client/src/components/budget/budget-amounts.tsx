import type { ReactNode } from "react";
import { BudgetActual } from "@/components/budget/budget-actual";
import { Amount } from "@/components/ui/amount";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";

type Props = {
	/** An amount, or a field that edits it. */
	planned: ReactNode;
	actual: number;
	/** One person's part of `actual`, when the page shows a person. */
	personActual?: number;
	remaining: number;
	/** Money short of plan that can still arrive: greyed, not flagged red. */
	isAwaited: boolean;
	currency: string;
	className?: string;
};

/** Planned, Actual, Remaining columns; Remaining turns red when negative, unless awaited. */
export function BudgetAmounts({
	planned,
	actual,
	personActual,
	remaining,
	isAwaited,
	currency,
	className,
}: Props) {
	const remainingText =
		remaining < 0 ? `-${formatMoney(-remaining, currency)}` : formatMoney(remaining, currency);
	return (
		<span
			className={cn(
				"grid shrink-0 grid-cols-3 gap-3 items-center text-right text-sm sm:w-80",
				className,
			)}
		>
			{planned}
			<BudgetActual actual={actual} personActual={personActual} currency={currency} />
			<Amount
				className={cn(remaining < 0 && (isAwaited ? "text-muted-foreground" : "text-negative"))}
			>
				{remainingText}
			</Amount>
		</span>
	);
}
