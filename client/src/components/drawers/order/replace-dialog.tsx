import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";

type Props = { open: boolean; onCancel: () => void; onConfirm: () => void };

// CONVENTION-DEVIATION: Base UI Dialog instead of ConfirmDialog, which would be placed inside the
// scrolled drawer that opens it and could end up off screen.
export function ReplaceDialog({ open, onCancel, onConfirm }: Props) {
	return (
		<Dialog open={open} onOpenChange={(next) => (next ? undefined : onCancel())}>
			<DialogContent className="max-w-sm">
				<DialogHeader>
					<DialogTitle>Replace what you set by hand?</DialogTitle>
					<DialogDescription>
						You already categorized, split, or linked this Transaction. Undo brings it back.
					</DialogDescription>
				</DialogHeader>
				<div className="flex justify-end gap-2">
					<Button variant="outline" onClick={onCancel}>
						Cancel
					</Button>
					<Button onClick={onConfirm}>Replace</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
