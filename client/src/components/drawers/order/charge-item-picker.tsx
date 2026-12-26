import { Checkbox } from "@/components/ui/checkbox";
import type { RetailItem } from "@/types";

type Props = {
	items: RetailItem[];
	selected: string[];
	onChange: (itemIds: string[]) => void;
};

/** The store does not say what this charge paid for, so the User marks the items. */
export function ChargeItemPicker({ items, selected, onChange }: Props) {
	function toggle(id: string, isOn: boolean) {
		onChange(isOn ? [...selected, id] : selected.filter((other) => other !== id));
	}
	return (
		<fieldset className="flex flex-col gap-1.5">
			<legend className="sr-only">Items this charge paid for</legend>
			{items.map((item) => (
				// biome-ignore lint/a11y/noLabelWithoutControl: Checkbox renders the labelled control.
				<label key={item.id} className="flex items-start gap-2">
					<Checkbox
						className="mt-0.5"
						checked={selected.includes(item.id)}
						onCheckedChange={(checked) => toggle(item.id, checked === true)}
					/>
					{item.title}
				</label>
			))}
		</fieldset>
	);
}
