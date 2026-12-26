import { toast } from "sonner";
import { inviteLink } from "@/auth/invite-token";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDay } from "@/lib/format";
import type { NewInvite } from "@/types/household";

type Props = { name: string; invite: NewInvite };

/** The link is only known right after it is made, so this is the one chance to copy it. */
export function InviteLink({ name, invite }: Props) {
	const link = inviteLink(invite.token);

	async function copy() {
		try {
			await navigator.clipboard.writeText(link);
			toast.success("Link copied");
		} catch (_error) {
			toast.error("Could not copy. Select the link and copy it.");
		}
	}

	return (
		<div className="flex w-full flex-col gap-2 rounded-lg bg-foreground/[0.04] p-3">
			<p className="text-sm break-words">
				Send this to {name}. It works once, for {invite.email}, until {formatDay(invite.expiresAt)}.
			</p>
			<div className="flex gap-2">
				<Input
					readOnly
					aria-label="Invite link"
					className="min-w-0 flex-1"
					value={link}
					onFocus={(event) => event.target.select()}
				/>
				<Button onClick={() => void copy()}>Copy link</Button>
			</div>
		</div>
	);
}
