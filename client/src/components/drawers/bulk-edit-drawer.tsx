import { type FormEvent, useState } from "react";
import { PersonSelect } from "@/components/household/person-select";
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
import { useMarkablePeople } from "@/hooks/use-household";
import { useBulkCategorize, useBulkGroup, useBulkPerson } from "@/hooks/use-transactions";
import { errorText } from "@/lib/error-text";

const KEEP = "keep";
const KEEP_OPTION = { value: KEEP, label: "Keep as is" };

/** Gives the selected Transactions one Category, one group, one person, or any of them. */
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
	const bulkPerson = useBulkPerson();
	const canMarkPerson = useMarkablePeople().length > 0;
	const { sheet, close } = useSheetClose(onClose);
	const [categoryId, setCategoryId] = useState("");
	const [groupId, setGroupId] = useState(KEEP);
	const [personId, setPersonId] = useState(KEEP);
	const [error, setError] = useState<string | null>(null);
	const count = transactionIds.length;

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		if (!categoryId && groupId === KEEP && personId === KEEP) {
			setError(`Pick a category${canMarkPerson ? ", a group, or a person" : " or a group"}.`);
			return;
		}
		try {
			if (categoryId) {
				await bulkCategorize.mutateAsync({ ids: transactionIds, categoryId });
			}
			if (groupId !== KEEP) {
				await bulkGroup.mutateAsync({ ids: transactionIds, groupId: groupId || null });
			}
			if (personId !== KEEP) {
				await bulkPerson.mutateAsync({ ids: transactionIds, personId: personId || null });
			}
			close(onDone);
		} catch (cause) {
			setError(errorText(cause, "Could not update. Try again."));
		}
	}

	return (
		<Sheet {...sheet}>
			<SheetContent>
				<SheetHeader>
					<SheetTitle>Edit {count === 1 ? "1 transaction" : `${count} transactions`}</SheetTitle>
					<SheetDescription>
						{canMarkPerson
							? "Set the category, the group, or the person on every selected transaction."
							: "Set the category, the group, or both on every selected transaction."}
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
							emptyOptions={[KEEP_OPTION, { value: "", label: "No group" }]}
							onValueChange={setGroupId}
						/>
					</div>
					{canMarkPerson ? (
						<div className="flex flex-col gap-1 text-sm">
							<label htmlFor="bulk-person">Person</label>
							<PersonSelect
								id="bulk-person"
								value={personId}
								extraOptions={[KEEP_OPTION]}
								onValueChange={setPersonId}
							/>
						</div>
					) : null}
					{error ? (
						<p role="alert" className="text-sm text-negative">
							{error}
						</p>
					) : null}
					<Button
						type="submit"
						disabled={bulkCategorize.isPending || bulkGroup.isPending || bulkPerson.isPending}
					>
						Apply
					</Button>
				</form>
			</SheetContent>
		</Sheet>
	);
}
