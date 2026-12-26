import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useInvitePerson } from "@/hooks/use-household";
import { errorText } from "@/lib/error-text";
import type { HouseholdPerson, NewInvite } from "@/types/household";

type Props = {
	person: HouseholdPerson;
	onCreated: (invite: NewInvite) => void;
	onCancel: () => void;
};

export function InviteForm({ person, onCreated, onCancel }: Props) {
	const invite = useInvitePerson();
	const errorId = useId();
	const [email, setEmail] = useState("");

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		try {
			onCreated(await invite.mutateAsync({ id: person.id, email }));
		} catch (_error) {
			// The field shows it, from `invite.error`.
		}
	}

	return (
		<form
			className="flex w-full flex-col gap-1"
			onSubmit={(event) => {
				void onSubmit(event);
			}}
		>
			<div className="flex flex-wrap gap-2">
				<Input
					autoFocus
					type="email"
					required
					aria-label={`${person.name}'s email`}
					aria-invalid={invite.isError}
					aria-describedby={invite.isError ? errorId : undefined}
					placeholder="Email"
					className="min-w-48 flex-1"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Escape") onCancel();
					}}
				/>
				<Button type="submit" disabled={invite.isPending}>
					Create link
				</Button>
				<Button variant="outline" onClick={onCancel}>
					Cancel
				</Button>
			</div>
			{invite.isError ? (
				<p id={errorId} role="alert" className="text-sm text-negative">
					{errorText(invite.error, "Could not create the invite")}
				</p>
			) : null}
		</form>
	);
}
