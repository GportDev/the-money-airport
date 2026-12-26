import { ExternalLink } from "lucide-react";
import { Amount } from "@/components/ui/amount";
import { QueryError } from "@/components/ui/query-error";
import { useTransactionPurchase } from "@/hooks/use-retail";
import { formatLongDate, formatMoney } from "@/lib/format";
import { STORES } from "@/lib/retail";
import type { PurchasedItem, TransactionDetail } from "@/types";

type Props = { transaction: TransactionDetail };

/** The items Retail Sync found behind this Transaction, under the part each one belongs to. */
export function TransactionPurchase({ transaction }: Props) {
	const { data: purchase, isError, isFetching, refetch } = useTransactionPurchase(transaction.id);
	if (isError) {
		return (
			<QueryError
				className="mx-4"
				message="Could not load the items of this purchase."
				isRetrying={isFetching}
				onRetry={() => void refetch()}
			/>
		);
	}
	if (!purchase) return null;
	const currency = transaction.isoCurrencyCode;
	const store = STORES[purchase.store].name;
	return (
		<section aria-labelledby="purchase-heading" className="flex flex-col gap-3 px-4 text-sm">
			<h3 id="purchase-heading" className="font-medium">
				Items bought
			</h3>
			{purchase.parts
				.filter((part) => part.items.length > 0)
				.map((part) => (
					<ItemGroup
						key={part.id}
						title={part.category?.name ?? "Uncategorized"}
						items={part.items}
						currency={currency}
					/>
				))}
			{purchase.looseItems.length > 0 ? (
				<ItemGroup title="Not in a part" items={purchase.looseItems} currency={currency} />
			) : null}
			{purchase.orders.map((order) => (
				<a
					key={order.id}
					href={order.url}
					target="_blank"
					rel="noreferrer"
					className="inline-flex items-center gap-1 self-start text-primary underline-offset-2 hover:underline"
				>
					{store} order from {formatLongDate(order.orderedOn)}
					<ExternalLink aria-hidden className="size-3.5" />
				</a>
			))}
		</section>
	);
}

function ItemGroup({
	title,
	items,
	currency,
}: {
	title: string;
	items: PurchasedItem[];
	currency: string;
}) {
	return (
		<div className="flex flex-col gap-1">
			<h4 className="text-xs font-medium text-muted-foreground">{title}</h4>
			<ul aria-label={`${title} items`} className="flex flex-col gap-1">
				{items.map((item) => (
					<li key={item.id} className="flex justify-between gap-3">
						<span className="min-w-0">
							{item.title}
							{item.quantity > 1 ? (
								<span className="text-muted-foreground"> × {item.quantity}</span>
							) : null}
						</span>
						<Amount className="shrink-0">{formatMoney(item.amount, currency)}</Amount>
					</li>
				))}
			</ul>
		</div>
	);
}
