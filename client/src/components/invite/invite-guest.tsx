import { Link } from "react-router";
import { withNext } from "@/auth/safe-next-path";
import { Button } from "@/components/ui/button";

const INVITE_PATH = "/invite";

export function InviteGuest({ email }: { email: string }) {
	return (
		<>
			<p className="text-sm break-words text-muted-foreground">
				Log in or sign up with {email} to join.
			</p>
			<div className="flex gap-2">
				<Button asChild className="flex-1">
					<Link to={withNext("/login", INVITE_PATH)}>Log in</Link>
				</Button>
				<Button asChild variant="outline" className="flex-1">
					<Link to={withNext("/signup", INVITE_PATH)}>Sign up</Link>
				</Button>
			</div>
		</>
	);
}
