import { toast } from "sonner";
import { useUndoCharge } from "@/hooks/use-retail";
import { errorText } from "@/lib/error-text";

/** Undo with its toast. Awaited, because the button that starts it unmounts once it is done. */
export function useUndoWithToast() {
	const { mutateAsync, isPending } = useUndoCharge();

	async function undo(chargeId: string) {
		try {
			await mutateAsync(chargeId);
			toast.success("Undone. The Transaction is back as it was.");
		} catch (error) {
			toast.error(errorText(error, "Could not undo"));
		}
	}

	return { undo, isPending };
}
