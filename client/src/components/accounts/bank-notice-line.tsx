import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { bankNotice } from "@/lib/bank-notice";
import { cn } from "@/lib/cn";
import type { BankAccount } from "@/types";

type Props = {
	account: BankAccount;
	/** Opens the fix the notice offers. */
	onFix: (account: BankAccount) => void;
	className?: string;
};

const FIX_LABELS = {
	update: "Update connection",
	credentials: "Replace Pluggy credentials",
};

/** Says why a Brazilian bank's account stopped updating, or will, with the way to fix it. */
export function BankNoticeLine({ account, onFix, className }: Props) {
	const notice = bankNotice(account);
	if (!notice) return null;
	return (
		<div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 text-sm", className)}>
			<p
				className={cn(
					"flex min-w-0 items-center gap-2",
					notice.isProblem ? "text-warning" : "text-muted-foreground",
				)}
			>
				<TriangleAlert aria-hidden className="size-4 shrink-0" />
				{notice.text}
			</p>
			{notice.fix ? (
				<Button variant="outline" size="sm" type="button" onClick={() => onFix(account)}>
					{FIX_LABELS[notice.fix]}
				</Button>
			) : null}
		</div>
	);
}
