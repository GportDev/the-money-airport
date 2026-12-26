import { useNavigate } from "react-router";
import { toast } from "sonner";
import { forgetInviteToken } from "@/auth/invite-token";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { useIsMember } from "@/hooks/use-household";
import { useAcceptInvite } from "@/hooks/use-invite";
import { errorText } from "@/lib/error-text";

export function InviteJoin({ token }: { token: string }) {
	const navigate = useNavigate();
	const accept = useAcceptInvite();
	const accounts = useAccounts();
	const isMember = useIsMember();
	const hasOwnAccounts = !isMember && (accounts.data ?? []).length > 0;

	async function join() {
		try {
			const { ownerName } = await accept.mutateAsync(token);
			forgetInviteToken();
			toast.success(`You joined ${ownerName}'s household`);
			void navigate("/", { replace: true });
		} catch (_error) {
			// Shown inline, from `accept.error`.
		}
	}

	return (
		<>
			{hasOwnAccounts ? (
				<p className="text-sm text-muted-foreground">
					Your own accounts will be set aside while you're in this household. They come back if you
					leave.
				</p>
			) : null}
			{accept.isError ? (
				<p role="alert" className="text-sm text-negative">
					{errorText(accept.error, "Could not join the household")}
				</p>
			) : null}
			<Button disabled={accept.isPending || accept.isSuccess} onClick={() => void join()}>
				{accept.isPending ? "Joining…" : "Join household"}
			</Button>
		</>
	);
}
