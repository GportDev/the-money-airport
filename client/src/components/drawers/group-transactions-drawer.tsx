import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ScrollContainerContext } from "@/components/layout/scroll-container";
import { TransactionFeed } from "@/components/transactions/transaction-feed";
import { TransactionFeedSkeleton } from "@/components/transactions/transaction-feed-skeleton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { QueryError } from "@/components/ui/query-error";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
	useSheetClose,
} from "@/components/ui/sheet";
import { useBulkGroup, useTransactionFeed } from "@/hooks/use-transactions";
import type { DatedGroup } from "@/lib/categories";
import { formatLongDate } from "@/lib/format";
import { toggled } from "@/lib/toggled";
import type { TransactionListItem } from "@/types";

type Props = {
	group: DatedGroup;
	onClose: () => void;
};

const isTransfer = (item: TransactionListItem) => item.tags.length > 0;

/** The Transactions from a group's days that are in no group yet, to pick and add. */
export function GroupTransactionsDrawer({ group, onClose }: Props) {
	const { sheet, close } = useSheetClose(onClose);
	const feed = useTransactionFeed({
		dateFrom: group.startsOn,
		dateTo: group.endsOn,
		isGrouped: false,
	});
	const items = useMemo(
		() => (feed.data?.pages.flatMap((page) => page.data) ?? []).filter((item) => !isTransfer(item)),
		[feed.data],
	);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const bulkGroup = useBulkGroup();
	const scrollRef = useRef<HTMLDivElement>(null);
	const countLabel = `${selected.size} transaction${selected.size === 1 ? "" : "s"}`;

	async function onAdd() {
		try {
			await bulkGroup.mutateAsync({ ids: [...selected], groupId: group.id });
			toast.success(`Added ${countLabel} to ${group.name}`);
			close();
		} catch (_error) {
			toast.error(`Could not add to ${group.name}`);
		}
	}

	return (
		<Sheet {...sheet}>
			<SheetContent className="sm:max-w-lg">
				<SheetHeader>
					<SheetTitle>Add to {group.name}</SheetTitle>
					<SheetDescription>
						Not in a group yet, {formatLongDate(group.startsOn)} to {formatLongDate(group.endsOn)}.
						Leave out what isn't part of it.
					</SheetDescription>
				</SheetHeader>
				{items.length > 0 ? (
					<label className="flex items-center gap-2 px-4 text-sm" htmlFor="group-select-all">
						<Checkbox
							id="group-select-all"
							checked={selected.size === items.length}
							onCheckedChange={(next) =>
								setSelected(new Set(next === true ? items.map((item) => item.id) : []))
							}
						/>
						Select all
					</label>
				) : null}
				<ScrollContainerContext.Provider value={scrollRef}>
					<div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto px-2">
						{feed.isPending ? (
							<TransactionFeedSkeleton />
						) : feed.isError ? (
							<QueryError
								message="Could not load transactions."
								isRetrying={feed.isFetching}
								onRetry={() => void feed.refetch()}
							/>
						) : (
							<TransactionFeed
								items={items}
								hasNextPage={feed.hasNextPage}
								isFetchingNextPage={feed.isFetchingNextPage}
								fetchNextPage={() => void feed.fetchNextPage()}
								onOpen={(item) => setSelected((current) => toggled(current, item.id))}
								selecting
								selected={selected}
								onToggle={(id) => setSelected((current) => toggled(current, id))}
								emptyMessage="Nothing left to add from these days."
							/>
						)}
					</div>
				</ScrollContainerContext.Provider>
				<SheetFooter>
					<Button
						type="button"
						disabled={selected.size === 0 || bulkGroup.isPending}
						onClick={() => void onAdd()}
					>
						Add {countLabel}
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}
