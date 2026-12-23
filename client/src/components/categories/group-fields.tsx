import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

export type GroupDraft = { startsOn: string; endsOn: string; isArchived: boolean };

type Props = {
	value: GroupDraft;
	onChange: (next: GroupDraft) => void;
	/** Only a saved group can be archived. */
	canArchive: boolean;
};

/** What only a group has: the days it covers, and whether it is archived. */
export function GroupFields({ value, onChange, canArchive }: Props) {
	return (
		<>
			<div className="grid grid-cols-2 gap-3">
				<label className="flex flex-col gap-1 text-sm" htmlFor="group-starts">
					Starts
					<Input
						id="group-starts"
						type="date"
						value={value.startsOn}
						required={value.endsOn !== ""}
						onChange={(event) => onChange({ ...value, startsOn: event.target.value })}
					/>
				</label>
				<label className="flex flex-col gap-1 text-sm" htmlFor="group-ends">
					Ends
					<Input
						id="group-ends"
						type="date"
						value={value.endsOn}
						min={value.startsOn || undefined}
						required={value.startsOn !== ""}
						onChange={(event) => onChange({ ...value, endsOn: event.target.value })}
					/>
				</label>
			</div>
			<p className="text-xs text-muted-foreground">
				Optional. With dates, you can add the transactions from those days in one go.
			</p>
			{canArchive ? (
				<label className="flex items-center gap-2 text-sm" htmlFor="group-archived">
					<Checkbox
						id="group-archived"
						checked={value.isArchived}
						onCheckedChange={(next) => onChange({ ...value, isArchived: next === true })}
					/>
					Archived: hide it from new months and pickers
				</label>
			) : null}
		</>
	);
}
