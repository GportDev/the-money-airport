import { useState } from "react";
import { ReportTransactionsDrawer } from "@/components/drawers/report-transactions-drawer";
import { TransactionDrawer } from "@/components/drawers/transaction-drawer";
import { monthEnd, monthLabel, monthStart } from "@/lib/month";

type Props = {
	category: { categoryId: string; categoryName: string };
	year: number;
	month: number;
	/** One person's id, or "shared"; missing for everyone. */
	person?: string;
	onClose: () => void;
};

/** A Category's Transactions in one month; closing an opened one returns to the list. */
export function CategoryTransactions({ category, year, month, person, onClose }: Props) {
	const [transactionId, setTransactionId] = useState<string | null>(null);
	if (transactionId) {
		return (
			<TransactionDrawer
				key={transactionId}
				transactionId={transactionId}
				onClose={() => setTransactionId(null)}
				onOpenSimilar={setTransactionId}
			/>
		);
	}
	return (
		<ReportTransactionsDrawer
			title={category.categoryName}
			description={monthLabel(year, month)}
			filters={{
				dateFrom: monthStart(year, month),
				dateTo: monthEnd(year, month),
				countedInIds: [category.categoryId],
				person,
			}}
			emptyMessage="No transactions this month."
			onClose={onClose}
			onOpenTransaction={setTransactionId}
		/>
	);
}
