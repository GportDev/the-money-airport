import { ExternalLink } from "lucide-react";

const PASSPORT_URL = "https://passport.pluggy.ai";

/** What the User does in Pluggy Passport before the app can read a bank. */
export function PassportSteps() {
	return (
		<ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
			<li>
				Sign in to{" "}
				<a
					href={PASSPORT_URL}
					target="_blank"
					rel="noreferrer"
					className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
				>
					Pluggy Passport
					<ExternalLink aria-hidden className="size-3.5" />
				</a>{" "}
				and connect your bank. It is free for your own accounts.
			</li>
			<li>Under API access, turn on that bank.</li>
			<li>Copy your Client ID, your Client Secret, and the bank's Item ID here.</li>
		</ol>
	);
}
