import { Trash2 } from "lucide-react";
import { useState } from "react";
import { DeletePersonDialog } from "@/components/settings/delete-person-dialog";
import { ProfileAvatar } from "@/components/settings/profile-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InlineText } from "@/components/ui/inline-text";
import { useRenamePerson } from "@/hooks/use-household";
import { errorText } from "@/lib/error-text";
import type { HouseholdPerson } from "@/types/household";

export function HouseholdPersonRow({ person }: { person: HouseholdPerson }) {
	const rename = useRenamePerson();
	const [isDeleting, setDeleting] = useState(false);

	async function saveName(name: string) {
		try {
			await rename.mutateAsync({ id: person.id, name });
		} catch (error) {
			throw new Error(errorText(error, "Could not save the name"));
		}
	}

	return (
		<li className="flex items-center gap-3 py-2">
			<ProfileAvatar name={person.name} className="size-8 text-xs" />
			<div className="min-w-0 flex-1">
				<InlineText aria-label={`Name of ${person.name}`} value={person.name} onCommit={saveName} />
			</div>
			{person.isYou ? <Badge>You</Badge> : null}
			{person.isOwner ? null : (
				<Button
					variant="ghost"
					size="icon"
					aria-label={`Delete ${person.name}`}
					className="text-muted-foreground hover:text-negative"
					onClick={() => setDeleting(true)}
				>
					<Trash2 aria-hidden className="size-4" />
				</Button>
			)}
			{isDeleting ? (
				<DeletePersonDialog person={person} onClose={() => setDeleting(false)} />
			) : null}
		</li>
	);
}
