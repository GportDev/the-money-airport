import { useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/auth/auth-client";
import { Button } from "@/components/ui/button";

type Props = { email: string; loginEmail: string };

export function InviteWrongLogin({ email, loginEmail }: Props) {
	const [isLoggingOut, setLoggingOut] = useState(false);

	/** Reloads this page, which still has the invite, without the old login's data. */
	async function logOut() {
		setLoggingOut(true);
		const result = await authClient.signOut();
		if (result.error) {
			setLoggingOut(false);
			toast.error(result.error.message ?? "Could not log out");
			return;
		}
		window.location.reload();
	}

	return (
		<>
			<p className="text-sm break-words">This invite is for {email}.</p>
			<p className="text-sm break-words text-muted-foreground">
				You are logged in as {loginEmail}. Log out to use the other email.
			</p>
			<Button variant="outline" disabled={isLoggingOut} onClick={() => void logOut()}>
				Log out
			</Button>
		</>
	);
}
