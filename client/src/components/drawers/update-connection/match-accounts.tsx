import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { formatMoney } from "@/lib/format";
import type { BankRenewal } from "@/types";

type Question = BankRenewal["questions"][number];
type Props = {
	questions: Question[];
	isSaving: boolean;
	onMatch: (choices: Record<string, string | null>) => void;
};

const NONE = "none";

/** Asks which new account each of the User's accounts is, when the app can't tell on its own. */
export function MatchAccounts({ questions, isSaving, onMatch }: Props) {
	const [picked, setPicked] = useState<Record<string, string>>({});
	const isComplete = questions.every(({ account }) => picked[account.id]);

	function onSubmit(event: FormEvent) {
		event.preventDefault();
		onMatch(
			Object.fromEntries(
				questions.map(({ account }) => {
					const choice = picked[account.id];
					return [account.id, !choice || choice === NONE ? null : choice];
				}),
			),
		);
	}

	return (
		<form aria-label="Match accounts" className="flex flex-col gap-3 px-4" onSubmit={onSubmit}>
			<p className="text-sm">
				The bank gave these accounts new numbers. Pick which one each account is, so its history
				goes on in the right place.
			</p>
			{questions.map(({ account, candidates }) => (
				<div key={account.id} className="flex flex-col gap-1 text-sm">
					<label htmlFor={`match-${account.id}`}>
						{account.name}
						{account.mask ? ` · …${account.mask}` : ""}
					</label>
					<SelectField
						id={`match-${account.id}`}
						value={picked[account.id] ?? ""}
						options={[
							...(picked[account.id] ? [] : [{ value: "", label: "Pick an account" }]),
							...candidates.map((candidate) => ({
								value: candidate.pluggyAccountId,
								label: candidateLabel(candidate),
							})),
							{ value: NONE, label: "None of these" },
						]}
						onValueChange={(choice) => setPicked({ ...picked, [account.id]: choice })}
					/>
				</div>
			))}
			<Button type="submit" disabled={!isComplete || isSaving}>
				{isSaving ? "Updating…" : "Update connection"}
			</Button>
		</form>
	);
}

function candidateLabel({
	name,
	mask,
	currentBalance,
	isoCurrencyCode,
}: Question["candidates"][number]) {
	return `${name}${mask ? ` …${mask}` : ""} · ${formatMoney(currentBalance, isoCurrencyCode)}`;
}
