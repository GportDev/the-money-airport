import { CredentialsForm } from "@/components/drawers/connect-bank/credentials-form";
import { UpdateConnectionForm } from "@/components/drawers/update-connection/update-connection-form";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	useSheetClose,
} from "@/components/ui/sheet";
import { bankNotice } from "@/lib/bank-notice";
import type { BankAccount } from "@/types";

type Props = { account: BankAccount; onClose: () => void };

/** The fix a bank's notice offers: a renewed connection, or new Pluggy credentials. */
export function BankFixDrawer({ account, onClose }: Props) {
	const { sheet, close } = useSheetClose(onClose);
	const isCredentials = bankNotice(account)?.fix === "credentials";
	const bank = account.institutionName ?? "this bank";
	return (
		<Sheet open={sheet.open} onOpenChange={sheet.onOpenChange}>
			<SheetContent className="overflow-y-auto pb-4">
				<SheetHeader className="pr-12">
					<SheetTitle>{isCredentials ? "Pluggy credentials" : `Update ${bank}`}</SheetTitle>
					<SheetDescription>
						{isCredentials
							? "Copy the new Client ID and Client Secret from Pluggy Passport. All your Brazilian banks use them."
							: "Your accounts carry on with their history."}
					</SheetDescription>
				</SheetHeader>
				{isCredentials ? (
					<CredentialsForm className="px-4" onSaved={() => close()} />
				) : account.pluggyConnection ? (
					<UpdateConnectionForm
						connectionId={account.pluggyConnection.id}
						onUpdated={() => close()}
					/>
				) : null}
			</SheetContent>
		</Sheet>
	);
}
