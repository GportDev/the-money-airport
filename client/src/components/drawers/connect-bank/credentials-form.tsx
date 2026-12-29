import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { CredentialFields } from "@/components/drawers/connect-bank/credential-fields";
import { Button } from "@/components/ui/button";
import { useReplacePluggyCredentials } from "@/hooks/use-pluggy";
import { cn } from "@/lib/cn";
import { errorText } from "@/lib/error-text";

type Props = {
	onSaved: () => void;
	onCancel?: () => void;
	className?: string;
};

/** Swaps the saved Pluggy credentials for new ones, once Pluggy accepts them. */
export function CredentialsForm({ onSaved, onCancel, className }: Props) {
	const replace = useReplacePluggyCredentials();
	const [credentials, setCredentials] = useState({ clientId: "", clientSecret: "" });

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		try {
			await replace.mutateAsync(credentials);
		} catch (_error) {
			return;
		}
		toast.success("Pluggy credentials saved");
		onSaved();
	}

	return (
		<form
			aria-label="Pluggy credentials"
			className={cn("flex flex-col gap-3", className)}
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
				{onCancel ? (
					<Button variant="ghost" size="sm" type="button" onClick={onCancel}>
						Cancel
					</Button>
				) : null}
			</div>
		</form>
	);
}
