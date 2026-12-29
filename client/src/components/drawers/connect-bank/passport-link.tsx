import { ExternalLink } from "lucide-react";

const PASSPORT_URL = "https://passport.pluggy.ai";

/** Opens Pluggy Passport, where the User authorizes each bank. */
export function PassportLink() {
	return (
		<a
			href={PASSPORT_URL}
			target="_blank"
			rel="noreferrer"
			className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
		>
			Pluggy Passport
			<ExternalLink aria-hidden className="size-3.5" />
		</a>
	);
}
