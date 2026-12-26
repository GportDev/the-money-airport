import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAddPerson } from "@/hooks/use-household";
import { errorText } from "@/lib/error-text";

/** "Add person", which turns into a name field in place. */
export function AddPersonRow() {
	const add = useAddPerson();
	const errorId = useId();
	const [isOpen, setOpen] = useState(false);
	const [name, setName] = useState("");

	function close() {
		setOpen(false);
		setName("");
		add.reset();
	}

	function onSubmit(event: FormEvent) {
		event.preventDefault();
		add.mutate(name, { onSuccess: close });
	}

	if (!isOpen) {
		return (
			<Button variant="outline" className="self-start" onClick={() => setOpen(true)}>
				Add person
			</Button>
		);
	}

	return (
		<form className="flex flex-col gap-1" onSubmit={onSubmit}>
			<div className="flex gap-2">
				<Input
					autoFocus
					aria-label="New person's name"
					aria-invalid={add.isError}
					aria-describedby={add.isError ? errorId : undefined}
					placeholder="Name"
					className="flex-1"
					value={name}
					onChange={(event) => setName(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Escape") close();
					}}
				/>
				<Button type="submit" disabled={add.isPending}>
					Add
				</Button>
				<Button variant="outline" onClick={close}>
					Cancel
				</Button>
			</div>
			{add.isError ? (
				<p id={errorId} role="alert" className="text-sm text-negative">
					{errorText(add.error, "Could not add this person")}
				</p>
			) : null}
		</form>
	);
}
