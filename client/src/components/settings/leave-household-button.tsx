import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useLeaveHousehold } from "@/hooks/use-household";
import { errorText } from "@/lib/error-text";

export function LeaveHouseholdButton({ ownerName }: { ownerName: string }) {
	const leave = useLeaveHousehold();
	const [isConfirming, setConfirming] = useState(false);

	async function onConfirm() {
		try {
			await leave.mutateAsync();
			// A full load, so nothing from the household stays on screen or in the cache.
			window.location.assign("/");
		} catch (error) {
			toast.error(errorText(error, "Could not leave the household"));
			setConfirming(false);
		}
	}

	return (
		<>
			<Button variant="danger-outline" className="self-start" onClick={() => setConfirming(true)}>
				Leave household
			</Button>
			{isConfirming ? (
				<ConfirmDialog
					title={`Leave ${ownerName}'s household?`}
					description="You go back to your own books. To return, you need a new invite."
					confirmLabel="Leave"
					isPending={leave.isPending || leave.isSuccess}
					onCancel={() => setConfirming(false)}
					onConfirm={() => void onConfirm()}
				/>
			) : null}
		</>
	);
}
