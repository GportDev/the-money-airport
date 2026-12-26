import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { acceptInvite, previewInvite } from "@/api/household";

const GONE = 410;

export function isInviteGone(error: unknown) {
	return error instanceof ApiError && error.status === GONE;
}

export function useInvitePreview(token: string | null) {
	return useQuery({
		queryKey: ["household-invite", token],
		queryFn: () => previewInvite(token ?? ""),
		enabled: token !== null,
		retry: (failures, error) => !isInviteGone(error) && failures < 1,
		staleTime: 0,
	});
}

export function useAcceptInvite() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: acceptInvite,
		// Everything loaded so far came from the login's own books.
		onSuccess: () => client.getQueryCache().clear(),
	});
}
