import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { inlineFieldVariants } from "@/components/ui/inline-text";
import { SavingIndicator } from "@/components/ui/saving-indicator";
import { useInlineCommit } from "@/hooks/use-inline-commit";
import { cn } from "@/lib/cn";
import { centsToMajorUnits, formatMoney, majorUnitsToCents } from "@/lib/format";

type Props = {
	label: string;
	/** Cents. */
	planned: number;
	currency: string;
	/** Rejects with a message to show when the amount is refused. */
	onSave: (cents: number) => Promise<unknown>;
};

/** A Category's planned amount, edited in its row: money at rest, a plain number while typing. */
export function PlannedField({ label, planned, currency, onSave }: Props) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [isFocused, setFocused] = useState(false);
	const field = useInlineCommit({
		value: centsToMajorUnits(planned),
		onCommit: savePlanned,
		allowEmpty: false,
	});
	const draftCents = majorUnitsToCents(field.draft);
	const restingValue = Number.isFinite(draftCents)
		? formatMoney(draftCents, currency)
		: field.draft;

	function savePlanned(value: string) {
		const cents = majorUnitsToCents(value);
		if (!Number.isFinite(cents) || cents < 0) {
			throw new Error("Enter a planned amount of 0 or more.");
		}
		return onSave(cents);
	}

	return (
		<span className="relative z-10 -my-1.5 -mr-[7px] -ml-3 flex sm:ml-0 min-w-0 items-center">
			<input
				ref={inputRef}
				aria-label={label}
				inputMode="decimal"
				value={isFocused ? field.draft : restingValue}
				onChange={(event) => field.setDraft(event.target.value)}
				onMouseDown={(event) => {
					if (isFocused) return;
					// The first click selects the whole amount instead of placing a caret in it.
					event.preventDefault();
					inputRef.current?.focus();
				}}
				onFocus={() => {
					// The plain number must be in place before selecting, or fast typing lands after it.
					flushSync(() => setFocused(true));
					inputRef.current?.select();
				}}
				onBlur={() => {
					setFocused(false);
					void field.commit();
				}}
				onKeyDown={(event) => {
					if (event.key === "Enter") inputRef.current?.blur();
					if (event.key === "Escape") {
						field.revert();
						requestAnimationFrame(() => inputRef.current?.blur());
					}
				}}
				className={cn(
					inlineFieldVariants(),
					"amount pr-1.5 pl-0.5 text-right group-hover/row:border-border",
				)}
			/>
			{field.isSaving ? <SavingIndicator className="absolute -left-4" /> : null}
		</span>
	);
}
