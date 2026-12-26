import { useState } from "react";
import { InviteForm } from "@/components/settings/invite-form";
import { InviteLink } from "@/components/settings/invite-link";
import { PendingInvite } from "@/components/settings/pending-invite";
import { Button } from "@/components/ui/button";
import type { HouseholdPerson, NewInvite } from "@/types/household";

/** Invite, then the link shown once, then the pending invite. */
export function PersonInvite({ person }: { person: HouseholdPerson }) {
	const [isAsking, setAsking] = useState(false);
	const [created, setCreated] = useState<NewInvite | null>(null);

	if (person.invite) {
		return (
			<>
				{created ? <InviteLink name={person.name} invite={created} /> : null}
				<PendingInvite person={person} invite={person.invite} onRenewed={setCreated} />
			</>
		);
	}
	if (isAsking) {
		return (
			<InviteForm
				person={person}
				onCreated={(invite) => {
					setCreated(invite);
					setAsking(false);
				}}
				onCancel={() => setAsking(false)}
			/>
		);
	}
	return (
		<Button
			variant="outline"
			size="sm"
			aria-label={`Invite ${person.name}`}
			onClick={() => setAsking(true)}
		>
			Invite
		</Button>
	);
}
