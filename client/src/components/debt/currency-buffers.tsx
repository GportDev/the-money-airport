import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccounts } from "@/hooks/use-accounts";
import { useUpdateSettings } from "@/hooks/use-dashboard";
import { centsToMajorUnits, majorUnitsToCents } from "@/lib/format";
import type { UserSettings } from "@/types";

type Props = {
	settings: UserSettings;
};

/** A Safety buffer for each other currency the User keeps Operating cash in (e.g. Reais). */
export function CurrencyBuffers({ settings }: Props) {
	const accounts = useAccounts();
	const currencies = [
		...new Set(
			(accounts.data ?? [])
				.filter((account) => account.inCashPlan && !account.isHidden)
				.map((account) => account.isoCurrencyCode)
				.filter((code) => code !== settings.currency),
		),
	].sort();
	if (currencies.length === 0) return null;
	return (
		<div className="flex flex-wrap items-end gap-3 text-sm">
			{currencies.map((code) => (
				<CurrencyBufferForm key={code} code={code} cents={settings.safetyBuffers[code] ?? 0} />
			))}
		</div>
	);
}

function CurrencyBufferForm({ code, cents }: { code: string; cents: number }) {
	const update = useUpdateSettings();
	const [value, setValue] = useState(centsToMajorUnits(cents));
	const id = `plan-buffer-${code}`;

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		const next = majorUnitsToCents(value);
		if (!Number.isFinite(next) || next < 0) {
			toast.error("The Safety buffer is 0 or more");
			return;
		}
		try {
			await update.mutateAsync({ safetyBuffers: { [code]: next } });
			toast.success(`${code} Safety buffer saved`);
		} catch (_error) {
			toast.error("Could not save the Safety buffer");
		}
	}

	return (
		<form className="flex items-end gap-2" onSubmit={onSubmit}>
			<label className="flex flex-col gap-1" htmlFor={id}>
				Safety buffer ({code})
				<Input
					id={id}
					className="w-28"
					type="number"
					inputMode="decimal"
					min="0"
					step="0.01"
					value={value}
					onChange={(event) => setValue(event.target.value)}
				/>
			</label>
			<Button variant="outline" type="submit" disabled={update.isPending}>
				Save {code} buffer
			</Button>
		</form>
	);
}
