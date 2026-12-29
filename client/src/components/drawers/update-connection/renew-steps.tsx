import { PassportLink } from "@/components/drawers/connect-bank/passport-link";

/** How the User renews a bank's authorization before the app can read it again. */
export function RenewSteps() {
	return (
		<ol className="flex list-decimal flex-col gap-1.5 px-4 pl-9 text-sm">
			<li>
				Sign in to <PassportLink /> and renew this bank, or connect it again.
			</li>
			<li>Under API access, check that the bank is on.</li>
			<li>Copy its Item ID here. It can be the same one or a new one.</li>
		</ol>
	);
}
