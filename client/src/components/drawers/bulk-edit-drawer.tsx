import { type FormEvent, useState } from "react";
import { CategoryCombobox } from "@/components/transactions/category-combobox";
import { GroupSelect } from "@/components/transactions/group-select";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	useSheetClose,
} from "@/components/ui/sheet";
import { useBulkCategorize, useBulkGroup } from "@/hooks/use-transactions";

const KEEP_GROUP = "keep";

/** Gives the selected Transactions one Category, one group, or both. */
export function BulkEditDrawer({
	transactionIds,
	onClose,
	onDone,
}: {
	transactionIds: string[];
	onClose: () => void;
	onDone: () => void;
}) {
	const bulkCategorize = useBulkCategorize();
	const bulkGroup = useBulkGroup();
	const { sheet, close } = useSheetClose(onClose);
	const [categoryId, setCategoryId] = useState("");
	const [groupId, setGroupId] = useState(KEEP_GROUP);
	const [error, setError] = useState<string | null>(null);
	const count = transactionIds.length;

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		if (!categoryId && groupId === KEEP_GROUP) {
			setError("Pick a category or a group.");
			return;
		}
		try {
			if (categoryId) {
				await bulkCategorize.mutateAsync({ ids: transactionIds, categoryId });
			}
			if (groupId !== KEEP_GROUP) {
				await bulkGroup.mutateAsync({ ids: transactionIds, groupId: groupId || null });
			}
			close(onDone);
		} catch {
			setError("Could not update. Try again.");
		}
	}

	return (
		<Sheet {...sheet}>
			<SheetContent>
				<SheetHeader>
					<SheetTitle>Edit {count === 1 ? "1 transaction" : `${count} transactions`}</SheetTitle>
					<SheetDescription>
						Set the category, the group, or both on every selected transaction.
					</SheetDescription>
				</SheetHeader>
				<form className="flex flex-col gap-3 px-4" onSubmit={onSubmit}>
					<label className="flex flex-col gap-1 text-sm" htmlFor="bulk-category">
						Category
						<CategoryCombobox
							id="bulk-category"
							value={categoryId || null}
							onValueChange={setCategoryId}
							className="rounded-md border border-border bg-card px-3 py-2 hover:border-border-strong"
						/>
					</label>
					<div className="flex flex-col gap-1 text-sm">
						<label htmlFor="bulk-group">Group</label>
						<GroupSelect
							id="bulk-group"
							value={groupId}
							emptyOptions={[
								{ value: KEEP_GROUP, label: "Keep as is" },
								{ value: "", label: "No group" },
							]}
							onValueChange={setGroupId}
						/>
					</div>
					{error ? (
						<p role="alert" className="text-sm text-negative">
							{error}
						</p>
					) : null}
					<Button type="submit" disabled={bulkCategorize.isPending || bulkGroup.isPending}>
						Apply
					</Button>
				</form>
			</SheetContent>
		</Sheet>
	);
}
