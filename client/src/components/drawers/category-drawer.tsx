import { toast } from "sonner";
import { CategoryForm, type CategoryFormDefaults } from "@/components/categories/category-form";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	useSheetClose,
} from "@/components/ui/sheet";
import type { Category } from "@/types";

type Props = {
	/** The Category to edit, or null to create one. */
	category: Category | null;
	defaults?: CategoryFormDefaults;
	description: string;
	onSaved?: (category: Category) => void;
	onClose: () => void;
};

/** Creates or edits one Category in its own drawer. */
export function CategoryDrawer({ category, defaults, description, onSaved, onClose }: Props) {
	const { sheet, close } = useSheetClose(onClose);
	const noun = (category ?? defaults)?.isGroup ? "group" : "category";

	return (
		<Sheet {...sheet}>
			<SheetContent className="overflow-y-auto">
				<SheetHeader>
					<SheetTitle>{category ? `Edit ${noun}` : `New ${noun}`}</SheetTitle>
					<SheetDescription>{description}</SheetDescription>
				</SheetHeader>
				<div className="px-4 pb-6">
					<CategoryForm
						category={category}
						defaults={defaults}
						onSaved={(saved) => {
							toast.success(`${saved.name} ${category ? "updated" : "created"}`);
							onSaved?.(saved);
							close();
						}}
						onCancel={() => close()}
					/>
				</div>
			</SheetContent>
		</Sheet>
	);
}
