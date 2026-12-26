import { Trash2 } from "lucide-react";
import { useState } from "react";
import { DeletePersonDialog } from "@/components/settings/delete-person-dialog";
import { Button } from "@/components/ui/button";
import type { HouseholdPerson } from "@/types/household";

export function DeletePersonButton({ person }: { person: HouseholdPerson }) {
	const [isDeleting, setDeleting] = useState(false);
	return (
		<>
			<Button
				variant="ghost"
				size="icon"
				aria-label={`Delete ${person.name}`}
				className="text-muted-foreground hover:text-negative"
				onClick={() => setDeleting(true)}
			>
				<Trash2 aria-hidden className="size-4" />
			</Button>
			{isDeleting ? (
				<DeletePersonDialog person={person} onClose={() => setDeleting(false)} />
			) : null}
		</>
	);
}
