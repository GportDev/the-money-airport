import { useSession } from "@/auth/use-session";
import { InviteGuest } from "@/components/invite/invite-guest";
import { InviteJoin } from "@/components/invite/invite-join";
import { InviteWrongLogin } from "@/components/invite/invite-wrong-login";
import type { InvitePreview } from "@/types/household";

type Props = { token: string; invite: InvitePreview };

/** The next step for whoever opened the link: log in, join, or switch to the invited email. */
export function InviteContent({ token, invite }: Props) {
	const loginEmail = useSession().data?.user.email;
	if (!loginEmail) return <InviteGuest email={invite.email} />;
	if (loginEmail.toLowerCase() !== invite.email) {
		return <InviteWrongLogin email={invite.email} loginEmail={loginEmail} />;
	}
	return <InviteJoin token={token} />;
}
