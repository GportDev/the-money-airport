import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { CredentialFields } from "@/components/drawers/connect-bank/credential-fields";
import { Button } from "@/components/ui/button";
import { useReplacePluggyCredentials } from "@/hooks/use-pluggy";
import { errorText } from "@/lib/error-text";

const EMPTY = { clientId: "", clientSecret: "" };

/** Says credentials are saved and swaps them for new ones. The saved ones never show. */
export function ReplaceCredentials() {
	const replace = useReplacePluggyCredentials();
	const [isOpen, setOpen] = useState(false);
	const [credentials, setCredentials] = useState(EMPTY);

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		try {
			await replace.mutateAsync(credentials);
		} catch (_error) {
			return;
		}
		toast.success("Pluggy credentials saved");
		setCredentials(EMPTY);
		setOpen(false);
	}

	if (!isOpen) {
		return (
			<div className="flex flex-wrap items-center justify-between gap-2 px-4 text-sm">
				<span className="text-muted-foreground">Your Pluggy credentials are saved.</span>
				<Button variant="outline" size="sm" onClick={() => setOpen(true)}>
					Replace Pluggy credentials
				</Button>
			</div>
		);
	}
	return (
		<form
			aria-label="Pluggy credentials"
			className="mx-4 flex flex-col gap-3 rounded-xl border border-border bg-card p-3"
			onSubmit={onSubmit}
		>
			<CredentialFields value={credentials} onChange={setCredentials} />
			{replace.isError ? (
				<p role="alert" className="text-sm text-negative">
					{errorText(replace.error, "Could not save the credentials. Try again.")}
				</p>
			) : null}
			<div className="flex gap-2">
				<Button type="submit" size="sm" disabled={replace.isPending}>
					{replace.isPending ? "Checking…" : "Save credentials"}
				</Button>
				<Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
					Cancel
				</Button>
			</div>
		</form>
	);
}
