import { PassportLink } from "@/components/drawers/connect-bank/passport-link";

/** What the User does in Pluggy Passport before the app can read a bank. */
export function PassportSteps() {
	return (
		<ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
			<li>
				Sign in to <PassportLink /> and connect your bank. It is free for your own accounts.
			</li>
			<li>Under API access, turn on that bank.</li>
			<li>Copy your Client ID, your Client Secret, and the bank's Item ID here.</li>
		</ol>
	);
}
