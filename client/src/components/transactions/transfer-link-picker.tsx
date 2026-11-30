import { toast } from "sonner";
import { Amount } from "@/components/ui/amount";
import { Button } from "@/components/ui/button";
import { useLinkTransfer, useTransferCandidates } from "@/hooks/use-transactions";
import { shortDate } from "@/lib/forecast";
import { formatSignedMoney } from "@/lib/format";
import type { TransactionDetail } from "@/types";

type Props = {
	transaction: TransactionDetail;
	onClose: () => void;
};

/** Picks the other side of a transfer between currencies (dollars out, Reais in). */
export function TransferLinkPicker({ transaction, onClose }: Props) {
	const candidates = useTransferCandidates(transaction.id, true);
	const link = useLinkTransfer();

	async function onPick(otherId: string) {
		try {
			await link.mutateAsync({ id: transaction.id, otherId });
			toast.success("Linked as transfer");
			onClose();
		} catch (_error) {
			toast.error("Could not link the transfer");
		}
	}

	return (
		<section
			aria-label="Link transfer"
			className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm"
		>
			<p className="text-muted-foreground">
				Pick the other side: Money moving the other way, in another currency, within a week.
			</p>
			{candidates.isError ? <p className="text-negative">Could not load the candidates.</p> : null}
			{candidates.data?.length === 0 ? <p>No matching Transaction yet.</p> : null}
			<ul className="flex flex-col">
				{(candidates.data ?? []).map((item) => (
					<li key={item.id}>
						<button
							type="button"
							disabled={link.isPending}
							onClick={() => void onPick(item.id)}
							className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left row-hover"
						>
							<span className="truncate">
								{item.merchantName ?? item.name} · {shortDate(item.date)}
							</span>
							<Amount>{formatSignedMoney(item.amount, item.isoCurrencyCode)}</Amount>
						</button>
					</li>
				))}
			</ul>
			<Button type="button" variant="ghost" size="sm" className="self-start" onClick={onClose}>
				Cancel
			</Button>
		</section>
	);
}
