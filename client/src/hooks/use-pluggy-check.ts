import { useQuery, useQueryClient } from "@tanstack/react-query";
import { checkPluggy } from "@/api/pluggy";
import { invalidateLedger } from "@/lib/invalidate";

const ASK_AGAIN_AFTER_MS = 30 * 60 * 1000;

/**
 * Looks for bank news when the app opens or comes back into view; the server skips banks checked
 * recently. It stays quiet when it fails, because the account itself says what is wrong.
 */
export function usePluggyCheck() {
	const client = useQueryClient();
	useQuery({
		queryKey: ["pluggy-check"],
		queryFn: async () => {
			const { checked } = await checkPluggy();
			if (checked > 0) await invalidateLedger(client);
			return checked;
		},
		staleTime: ASK_AGAIN_AFTER_MS,
		retry: false,
	});
}
