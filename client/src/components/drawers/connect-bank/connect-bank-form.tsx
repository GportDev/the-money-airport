import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { CredentialFields } from "@/components/drawers/connect-bank/credential-fields";
import { FoundAccounts } from "@/components/drawers/connect-bank/found-accounts";
import { TextField } from "@/components/drawers/connect-bank/text-field";
import { Button } from "@/components/ui/button";
import { useConnectBank, useFindBankAccounts } from "@/hooks/use-pluggy";
import { errorText } from "@/lib/error-text";

const MAX_BANK_NAME_LENGTH = 60;

type Props = {
	/** False on the first bank, which also asks for the Pluggy credentials. */
	hasCredentials: boolean;
	onConnected: () => void;
};

/** Finds a bank's accounts from its Item ID, then connects the ones the User picks. */
export function ConnectBankForm({ hasCredentials, onConnected }: Props) {
	const find = useFindBankAccounts();
	const connect = useConnectBank();
	const [credentials, setCredentials] = useState({ clientId: "", clientSecret: "" });
	const [itemId, setItemId] = useState("");
	const [bankName, setBankName] = useState("");
	const error = connect.error ?? find.error;
	const typed = { itemId, ...(hasCredentials ? {} : { credentials }) };

	function edit<T>(set: (value: T) => void) {
		return (value: T) => {
			set(value);
			find.reset();
			connect.reset();
		};
	}

	function onFind(event: FormEvent) {
		event.preventDefault();
		connect.reset();
		find.mutate(typed);
	}

	async function onConnect(accountIds: string[]) {
		try {
			const connected = await connect.mutateAsync({ ...typed, bankName, accountIds });
			toast.success(`${connected.bankName} connected`);
			onConnected();
		} catch (_error) {
			// The mutation keeps the error, and the drawer shows it above the accounts.
		}
	}

	return (
		<>
			<form className="flex flex-col gap-3 px-4" onSubmit={onFind}>
				{hasCredentials ? null : (
					<CredentialFields value={credentials} onChange={edit(setCredentials)} />
				)}
				<TextField label="Item ID" value={itemId} onValueChange={edit(setItemId)} />
				<TextField
					label="Bank name"
					hint="Pluggy does not say which bank it is. Use the name you want to see."
					placeholder="Nubank"
					value={bankName}
					maxLength={MAX_BANK_NAME_LENGTH}
					onValueChange={setBankName}
				/>
				{error ? (
					<p role="alert" className="text-sm text-negative">
						{errorText(error, "Could not reach Pluggy. Try again.")}
					</p>
				) : null}
				<Button type="submit" variant={find.data ? "outline" : "primary"} disabled={find.isPending}>
					{find.isPending ? "Finding accounts…" : "Find accounts"}
				</Button>
			</form>
			{find.data ? (
				<FoundAccounts
					key={find.submittedAt}
					found={find.data}
					isConnecting={connect.isPending}
					onConnect={(accountIds) => void onConnect(accountIds)}
				/>
			) : null}
		</>
	);
}
