import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useCancelInvite, useInvitePerson } from "@/hooks/use-household";
import { errorText } from "@/lib/error-text";
import { formatDay } from "@/lib/format";
import type { HouseholdPerson, NewInvite, PersonInvite } from "@/types/household";

type Props = {
	person: HouseholdPerson;
	invite: PersonInvite;
	onRenewed: (invite: NewInvite | null) => void;
};

export function PendingInvite({ person, invite, onRenewed }: Props) {
	const renew = useInvitePerson();
	const cancel = useCancelInvite();
	const isBusy = renew.isPending || cancel.isPending;

	async function makeNewLink() {
		try {
			onRenewed(await renew.mutateAsync({ id: person.id, email: invite.email }));
		} catch (error) {
			toast.error(errorText(error, "Could not create a new link"));
		}
	}

	async function cancelInvite() {
		try {
			await cancel.mutateAsync(person.id);
			onRenewed(null);
		} catch (error) {
			toast.error(errorText(error, "Could not cancel the invite"));
		}
	}

	return (
		<div className="flex flex-wrap items-center gap-2">
			<p className="text-sm text-muted-foreground">
				{invite.isExpired
					? "Invite expired"
					: `Invite pending, expires ${formatDay(invite.expiresAt)}`}
			</p>
			<Button
				variant="outline"
				size="sm"
				disabled={isBusy}
				aria-label={`New link for ${person.name}`}
				onClick={() => void makeNewLink()}
			>
				New link
			</Button>
			<Button
				variant="outline"
				size="sm"
				disabled={isBusy}
				aria-label={`Cancel invite for ${person.name}`}
				onClick={() => void cancelInvite()}
			>
				Cancel invite
			</Button>
		</div>
	);
}
