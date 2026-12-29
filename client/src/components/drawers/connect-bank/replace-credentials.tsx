import { useState } from "react";
import { CredentialsForm } from "@/components/drawers/connect-bank/credentials-form";
import { Button } from "@/components/ui/button";

/** Says credentials are saved and swaps them for new ones. The saved ones never show. */
export function ReplaceCredentials() {
	const [isOpen, setOpen] = useState(false);
	if (isOpen) {
		return (
			<CredentialsForm
				className="mx-4 rounded-xl border border-border bg-card p-3"
				onSaved={() => setOpen(false)}
				onCancel={() => setOpen(false)}
			/>
		);
	}
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 px-4 text-sm">
			<span className="text-muted-foreground">Your Pluggy credentials are saved.</span>
			<Button variant="outline" size="sm" onClick={() => setOpen(true)}>
				Replace Pluggy credentials
			</Button>
		</div>
	);
}
