import { Popover } from "@base-ui/react/popover";
import { useRef } from "react";
import { toast } from "sonner";
import { CategoryForm, type CategoryFormDefaults } from "@/components/categories/category-form";
import type { Category } from "@/types";

type Props = {
	/** What it opens next to: the button, row, or picker that asked for it. */
	anchor: HTMLElement | null;
	align?: "start" | "end";
	/** The Category to edit, or null to create one. */
	category: Category | null;
	defaults?: CategoryFormDefaults;
	description?: string;
	/** Runs after `onClose`, so it may open what comes next. */
	onSaved?: (category: Category) => void;
	onClose: () => void;
};

/** Creates or edits one Category in a small card next to where it was asked for. */
export function CategoryPopover({
	anchor,
	align = "start",
	category,
	defaults,
	description,
	onSaved,
	onClose,
}: Props) {
	const nameRef = useRef<HTMLInputElement>(null);
	const noun = (category ?? defaults)?.isGroup ? "group" : "category";

	return (
		<Popover.Root open onOpenChange={(next) => !next && onClose()}>
			<Popover.Portal>
				<Popover.Positioner
					anchor={anchor}
					side="bottom"
					align={align}
					sideOffset={6}
					collisionPadding={8}
					className="z-50"
				>
					<Popover.Popup
						initialFocus={nameRef}
						finalFocus={() => anchor}
						className="flex max-h-(--available-height) w-80 max-w-[calc(100vw-1rem)] origin-(--transform-origin) flex-col gap-3 overflow-y-auto rounded-xl border border-border bg-card p-4 text-sm shadow-pop outline-none data-[open]:animate-pop-in"
					>
						<div className="flex flex-col gap-1">
							<Popover.Title className="font-semibold">
								{category ? `Edit ${noun}` : `New ${noun}`}
							</Popover.Title>
							{description ? (
								<Popover.Description className="text-xs text-muted-foreground">
									{description}
								</Popover.Description>
							) : null}
						</div>
						<CategoryForm
							category={category}
							defaults={defaults}
							onSaved={(saved) => {
								toast.success(`${saved.name} ${category ? "updated" : "created"}`);
								onClose();
								onSaved?.(saved);
							}}
							onCancel={onClose}
							nameRef={nameRef}
						/>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
