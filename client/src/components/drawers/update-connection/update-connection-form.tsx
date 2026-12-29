import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/drawers/connect-bank/text-field";
import { MatchAccounts } from "@/components/drawers/update-connection/match-accounts";
import { RenewSteps } from "@/components/drawers/update-connection/renew-steps";
import { Button } from "@/components/ui/button";
import { useRenewBank } from "@/hooks/use-pluggy";
import { errorText } from "@/lib/error-text";

type Props = {
	connectionId: string;
	onUpdated: () => void;
};

/** Takes the renewed bank's Item ID, and asks about accounts the app can't match alone. */
export function UpdateConnectionForm({ connectionId, onUpdated }: Props) {
	const renew = useRenewBank();
	const [itemId, setItemId] = useState("");
	const [questions, setQuestions] = useState<NonNullable<typeof renew.data>["questions"]>([]);

	async function onRenew(choices?: Record<string, string | null>) {
		try {
			const result = await renew.mutateAsync({ connectionId, itemId, choices });
			setQuestions(result.questions);
			if (result.questions.length > 0) return;
			toast.success(`${result.bankName} updated`);
			onUpdated();
		} catch (_error) {
			// The mutation keeps the error, and the form shows it.
		}
	}

	function onSubmit(event: FormEvent) {
		event.preventDefault();
		void onRenew();
	}

	return (
		<>
			<RenewSteps />
			<form className="flex flex-col gap-3 px-4" onSubmit={onSubmit}>
				<TextField
					label="Item ID"
					value={itemId}
					onValueChange={(value) => {
						setItemId(value);
						setQuestions([]);
						renew.reset();
					}}
				/>
				{renew.isError ? (
					<p role="alert" className="text-sm text-negative">
						{errorText(renew.error, "Could not reach Pluggy. Try again.")}
					</p>
				) : null}
				{questions.length === 0 ? (
					<Button type="submit" disabled={renew.isPending}>
						{renew.isPending ? "Updating…" : "Update connection"}
					</Button>
				) : null}
			</form>
			{questions.length > 0 ? (
				<MatchAccounts
					questions={questions}
					isSaving={renew.isPending}
					onMatch={(choices) => void onRenew(choices)}
				/>
			) : null}
		</>
	);
}
