import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useDeletePerson } from "@/hooks/use-household";
import { errorText } from "@/lib/error-text";
import type { HouseholdPerson } from "@/types/household";

type Props = { person: HouseholdPerson; onClose: () => void };

export function DeletePersonDialog({ person, onClose }: Props) {
	const remove = useDeletePerson();

	async function onConfirm() {
		try {
			await remove.mutateAsync(person.id);
			toast.success(`${person.name} deleted`);
		} catch (error) {
			toast.error(errorText(error, `Could not delete ${person.name}`));
		} finally {
			onClose();
		}
	}

	return (
		<ConfirmDialog
			title={`Delete ${person.name}?`}
			isPending={remove.isPending}
			onCancel={onClose}
			onConfirm={() => void onConfirm()}
		/>
	);
}
