import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useRemoveAccess } from "@/hooks/use-household";
import { errorText } from "@/lib/error-text";
import type { HouseholdPerson } from "@/types/household";

export function RemoveAccessButton({ person }: { person: HouseholdPerson }) {
	const remove = useRemoveAccess();
	const [isConfirming, setConfirming] = useState(false);

	async function onConfirm() {
		try {
			await remove.mutateAsync(person.id);
			toast.success(`${person.name} no longer has access`);
		} catch (error) {
			toast.error(errorText(error, `Could not remove ${person.name}'s access`));
			setConfirming(false);
		}
	}

	return (
		<>
			<Button
				variant="danger-outline"
				size="sm"
				aria-label={`Remove access for ${person.name}`}
				onClick={() => setConfirming(true)}
			>
				Remove access
			</Button>
			{isConfirming ? (
				<ConfirmDialog
					title={`Remove ${person.name}'s access?`}
					description={`${person.name} stays in the list, and Transactions marked to them stay marked.`}
					confirmLabel="Remove access"
					isPending={remove.isPending}
					onCancel={() => setConfirming(false)}
					onConfirm={() => void onConfirm()}
				/>
			) : null}
		</>
	);
}
