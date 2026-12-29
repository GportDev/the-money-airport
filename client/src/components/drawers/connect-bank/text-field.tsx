import { useId } from "react";
import { Input } from "@/components/ui/input";

type Props = Omit<React.ComponentProps<"input">, "value" | "onChange" | "id"> & {
	label: string;
	hint?: string;
	value: string;
	onValueChange: (value: string) => void;
};

/** A labelled text field with an optional line of help under it. */
export function TextField({ label, hint, value, onValueChange, ...props }: Props) {
	const id = useId();
	const hintId = `${id}-hint`;
	return (
		<div className="flex flex-col gap-1 text-sm">
			<label htmlFor={id}>{label}</label>
			<Input
				id={id}
				value={value}
				onChange={(event) => onValueChange(event.target.value)}
				aria-describedby={hint ? hintId : undefined}
				autoComplete="off"
				spellCheck={false}
				required
				{...props}
			/>
			{hint ? (
				<p id={hintId} className="text-xs text-muted-foreground">
					{hint}
				</p>
			) : null}
		</div>
	);
}
