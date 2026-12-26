import { toast } from "sonner";
import { PersonSelect } from "@/components/household/person-select";
import { useOptimisticValue } from "@/hooks/use-optimistic-value";
import { useUpdateTransaction } from "@/hooks/use-transactions";
import { errorText } from "@/lib/error-text";
import type { TransactionDetail } from "@/types";

type Props = { transaction: TransactionDetail; onSaved?: () => void };

/** Who the Transaction is marked to; a pick shows at once and goes back if the save fails. */
export function TransactionPerson({ transaction, onSaved }: Props) {
	const update = useUpdateTransaction();
	const person = useOptimisticValue(transaction.person?.id ?? "");

	function onValueChange(id: string) {
		person.setValue(id);
		update.mutate(
			{ id: transaction.id, personId: id || null },
			{
				onSuccess: onSaved,
				onError: (error) => {
					person.revert();
					toast.error(errorText(error, "Could not save. Try again."));
				},
			},
		);
	}

	return (
		<PersonSelect
			variant="ghost"
			className="-ml-2.5 w-full font-normal"
			value={person.value}
			onValueChange={onValueChange}
		/>
	);
}
