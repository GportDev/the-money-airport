import { toast } from "sonner";
import { PersonSelect } from "@/components/household/person-select";
import { useUpdateAccount } from "@/hooks/use-accounts";
import { useOptimisticValue } from "@/hooks/use-optimistic-value";
import { errorText } from "@/lib/error-text";
import type { BankAccount } from "@/types";

/** Who new Transactions on this BankAccount are marked to. */
export function AccountUsualPerson({ account }: { account: BankAccount }) {
	const update = useUpdateAccount();
	const usual = useOptimisticValue(account.usualPersonId ?? "");

	function onValueChange(id: string) {
		usual.setValue(id);
		update.mutate(
			{ id: account.id, usualPersonId: id || null },
			{
				onError: (error) => {
					usual.revert();
					toast.error(errorText(error, "Could not change Usual person"));
				},
			},
		);
	}

	return (
		<PersonSelect
			aria-label="Usual person"
			emptyLabel="Nobody"
			variant="ghost"
			className="-ml-2.5 w-full font-normal"
			value={usual.value}
			onValueChange={onValueChange}
		/>
	);
}
