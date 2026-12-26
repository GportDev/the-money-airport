import { useMemo } from "react";
import { useLocation } from "react-router";
import { readInviteToken } from "@/auth/invite-token";
import { useSessionGate } from "@/auth/use-session";
import { AuthCardSkeleton } from "@/components/auth/auth-card-skeleton";
import { BrandLockup } from "@/components/brand/brand-lockup";
import { InviteContent } from "@/components/invite/invite-content";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { QueryError } from "@/components/ui/query-error";
import { isInviteGone, useInvitePreview } from "@/hooks/use-invite";
import { errorText } from "@/lib/error-text";

const NO_TOKEN = "Open your invite link again to join.";

export function InvitePage() {
	const { hash } = useLocation();
	const token = useMemo(() => readInviteToken(hash), [hash]);
	const session = useSessionGate();
	const invite = useInvitePreview(token);

	if (session.loading || invite.isLoading) {
		return <AuthCardSkeleton />;
	}

	const isDeadEnd = token === null || isInviteGone(invite.error);
	return (
		<div className="flex min-h-svh items-center justify-center bg-background p-6">
			<Card className="w-full max-w-sm">
				<CardHeader>
					<BrandLockup />
					<h1 className="text-xl font-semibold break-words">
						{invite.data ? `${invite.data.ownerName} invited you` : "Household invite"}
					</h1>
				</CardHeader>
				<CardContent className="flex flex-col gap-3">
					{isDeadEnd ? (
						<p role="alert" className="text-sm">
							{token === null ? NO_TOKEN : errorText(invite.error, "This invite no longer works.")}
						</p>
					) : null}
					{invite.isError && !isDeadEnd ? (
						<QueryError
							message="Could not load the invite."
							isRetrying={invite.isFetching}
							onRetry={() => void invite.refetch()}
						/>
					) : null}
					{token && invite.data ? (
						<>
							<p className="text-sm">
								Share {invite.data.ownerName}'s accounts, budget, and reports as{" "}
								{invite.data.personName}.
							</p>
							<InviteContent token={token} invite={invite.data} />
						</>
					) : null}
				</CardContent>
			</Card>
		</div>
	);
}
