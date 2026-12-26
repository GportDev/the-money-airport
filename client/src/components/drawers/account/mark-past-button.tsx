import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useMarkPast } from "@/hooks/use-accounts";
import { useMarkablePeople } from "@/hooks/use-household";
import { errorText } from "@/lib/error-text";
import type { BankAccount } from "@/types";

function transactions(count: number, adjective = "") {
	return `${count} ${adjective}${count === 1 ? "Transaction" : "Transactions"}`;
}

/** Offers to give the BankAccount's Shared Transactions to its usual person. */
export function MarkPastButton({ account }: { account: BankAccount }) {
	const mark = useMarkPast();
	const [isConfirming, setConfirming] = useState(false);
	const person = useMarkablePeople().find((row) => row.id === account.usualPersonId);
	if (!person || account.sharedCount === 0) return null;
	const offer = `Mark ${transactions(account.sharedCount, "past ")} as ${person.name}`;

	function onConfirm() {
		setConfirming(false);
		mark.mutate(account.id, {
			onSuccess: ({ updated }) =>
				toast.success(`Marked ${transactions(updated)} as ${person?.name}`),
			onError: (error) => toast.error(errorText(error, "Could not mark them. Try again.")),
		});
	}

	return (
		<div className="px-4">
			<Button
				variant="outline"
				size="sm"
				disabled={mark.isPending}
				onClick={() => setConfirming(true)}
			>
				{mark.isPending ? "Marking…" : offer}
			</Button>
			{isConfirming ? (
				<ConfirmDialog
					title={`${offer}?`}
					description="This also covers Transactions someone set to Shared by hand. The ones marked to somebody stay as they are."
					confirmLabel={`Mark as ${person.name}`}
					confirmVariant="primary"
					onCancel={() => setConfirming(false)}
					onConfirm={onConfirm}
				/>
			) : null}
		</div>
	);
}
