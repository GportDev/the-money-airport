import { TextField } from "@/components/drawers/connect-bank/text-field";
import type { PluggyCredentials } from "@/types";

const MAX_KEY_LENGTH = 200;

type Props = {
	value: PluggyCredentials;
	onChange: (value: PluggyCredentials) => void;
};

/** The User's Pluggy Client ID and Client Secret. */
export function CredentialFields({ value, onChange }: Props) {
	return (
		<>
			<TextField
				label="Client ID"
				value={value.clientId}
				maxLength={MAX_KEY_LENGTH}
				onValueChange={(clientId) => onChange({ ...value, clientId })}
			/>
			<TextField
				label="Client Secret"
				type="password"
				autoComplete="new-password"
				value={value.clientSecret}
				maxLength={MAX_KEY_LENGTH}
				onValueChange={(clientSecret) => onChange({ ...value, clientSecret })}
			/>
		</>
	);
}
