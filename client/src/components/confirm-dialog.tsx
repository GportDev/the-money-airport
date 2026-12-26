import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function ConfirmDialog({
	title,
	description,
	onCancel,
	onConfirm,
	confirmLabel = "Delete",
	confirmVariant = "danger",
	isPending = false,
}: {
	title: string;
	/** What happens after confirming, when the title alone does not say it. */
	description?: ReactNode;
	onCancel: () => void;
	onConfirm: () => void;
	confirmLabel?: string;
	/** `primary` when confirming deletes or removes nothing. */
	confirmVariant?: "danger" | "primary";
	isPending?: boolean;
}) {
	return (
		<div
			role="alertdialog"
			aria-modal="true"
			aria-labelledby="confirm-dialog-title"
			aria-describedby={description ? "confirm-dialog-description" : undefined}
			className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-foreground/40 p-4"
		>
			<div className="w-full max-w-sm animate-pop-in rounded-xl border border-border bg-card p-4">
				<h2 id="confirm-dialog-title" className="text-base font-semibold">
					{title}
				</h2>
				{description ? (
					<p id="confirm-dialog-description" className="mt-2 text-sm text-muted-foreground">
						{description}
					</p>
				) : null}
				<div className="mt-4 flex justify-end gap-2">
					<Button variant="outline" type="button" onClick={onCancel}>
						Cancel
					</Button>
					<Button variant={confirmVariant} type="button" disabled={isPending} onClick={onConfirm}>
						{confirmLabel}
					</Button>
				</div>
			</div>
		</div>
	);
}
