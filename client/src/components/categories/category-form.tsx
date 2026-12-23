import { type FormEvent, useState } from "react";
import { ApiError } from "@/api/client";
import { type GroupDraft, GroupFields } from "@/components/categories/group-fields";
import { Button } from "@/components/ui/button";
import { EmojiSelect } from "@/components/ui/emoji-select";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { useCreateCategory, useUpdateCategory } from "@/hooks/use-categories";
import { GROUP_DESCRIPTION } from "@/lib/categories";
import { DEFAULT_CATEGORY_EMOJI, toEmoji } from "@/lib/emoji-icon";
import type { BudgetGroup, Category, CategoryKind } from "@/types";

const BUDGET_GROUPS: { key: BudgetGroup; label: string }[] = [
	{ key: "fixed", label: "Fixed" },
	{ key: "flexible", label: "Flexible" },
	{ key: "non_monthly", label: "Non-monthly" },
];

/** A group is an expense Category underneath, but it is its own choice here. */
type FormKind = CategoryKind | "group";

const KIND_OPTIONS: { value: FormKind; label: string }[] = [
	{ value: "expense", label: "Expense" },
	{ value: "group", label: "Group" },
	{ value: "income", label: "Income" },
	{ value: "transfer", label: "Transfer" },
];

/** What a new Category starts with. */
export type CategoryFormDefaults = Partial<
	Pick<Category, "name" | "kind" | "budgetGroup" | "isGroup">
>;

type Props = {
	/** The Category to edit, or null to create one. */
	category: Category | null;
	defaults?: CategoryFormDefaults;
	onSaved: (category: Category) => void;
	onCancel: () => void;
};

/** Only an expense Category can turn into a group. */
function kindOptions(category: Category | null) {
	const canBeGroup = !category || category.kind === "expense";
	return KIND_OPTIONS.filter((option) => option.value !== "group" || canBeGroup);
}

/** Create or edit form for one Category. */
export function CategoryForm({ category, defaults, onSaved, onCancel }: Props) {
	const create = useCreateCategory();
	const update = useUpdateCategory();
	const initial = category ?? defaults;
	const [name, setName] = useState(initial?.name ?? "");
	const [color, setColor] = useState(category?.color ?? "#6B7280");
	const [icon, setIcon] = useState(category ? toEmoji(category.icon) : DEFAULT_CATEGORY_EMOJI);
	const [kind, setKind] = useState<FormKind>(
		initial?.isGroup ? "group" : (initial?.kind ?? "expense"),
	);
	const [budgetGroup, setBudgetGroup] = useState<BudgetGroup>(initial?.budgetGroup ?? "flexible");
	const [group, setGroup] = useState<GroupDraft>({
		startsOn: category?.startsOn ?? "",
		endsOn: category?.endsOn ?? "",
		isArchived: category?.isArchived ?? false,
	});
	const isGroup = kind === "group";
	const noun = isGroup ? "group" : "category";
	const isBecomingGroup = isGroup && category !== null && !category.isGroup;
	const [error, setError] = useState<string | null>(null);

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		setError(null);
		const body = {
			name,
			color,
			icon,
			kind: isGroup ? ("expense" as const) : kind,
			budgetGroup: kind === "expense" || isGroup ? budgetGroup : null,
			isGroup,
			startsOn: (isGroup && group.startsOn) || null,
			endsOn: (isGroup && group.endsOn) || null,
			isArchived: isGroup && group.isArchived,
		};
		try {
			const saved = category
				? await update.mutateAsync({ id: category.id, ...body })
				: await create.mutateAsync(body);
			onSaved(saved);
		} catch (cause) {
			const message = cause instanceof ApiError ? cause.apiMessage : null;
			setError(message ?? `Could not save this ${noun}.`);
		}
	}

	return (
		<form
			className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3"
			onSubmit={onSubmit}
		>
			<label className="flex flex-col gap-1 text-sm" htmlFor="category-name">
				Name
				<Input
					id="category-name"
					value={name}
					onChange={(event) => setName(event.target.value)}
					required
				/>
			</label>
			<div className="flex gap-3">
				<label className="flex flex-col gap-1 text-sm" htmlFor="category-color">
					Color
					<input
						id="category-color"
						type="color"
						className="h-10 w-14 rounded-md border border-border bg-card"
						value={color}
						onChange={(event) => setColor(event.target.value)}
					/>
				</label>
				<div className="flex flex-col gap-1 text-sm">
					<span id="category-icon-label">Icon</span>
					<EmojiSelect aria-labelledby="category-icon-label" value={icon} onValueChange={setIcon} />
				</div>
			</div>
			{category?.isUncategorized || category?.isGroup ? null : (
				<div className="flex flex-col gap-1 text-sm">
					<label htmlFor="category-kind">Kind</label>
					<SelectField
						id="category-kind"
						value={kind}
						options={kindOptions(category)}
						onValueChange={setKind}
					/>
				</div>
			)}
			{isGroup ? (
				<>
					<p className="text-xs text-muted-foreground">
						{GROUP_DESCRIPTION}
						{isBecomingGroup
							? " The transactions in this category join the group and get the category your bank suggests, or Uncategorized. Rules that use it are removed. This can't be undone."
							: null}
					</p>
					<GroupFields value={group} onChange={setGroup} canArchive={category?.isGroup ?? false} />
				</>
			) : null}
			{kind === "expense" || isGroup ? (
				<div className="flex flex-col gap-1 text-sm">
					<label htmlFor="category-budget-group">Budget group</label>
					<SelectField
						id="category-budget-group"
						value={budgetGroup}
						options={BUDGET_GROUPS.map((group) => ({ value: group.key, label: group.label }))}
						onValueChange={setBudgetGroup}
					/>
				</div>
			) : null}
			{error ? (
				<p role="alert" className="text-sm text-negative">
					{error}
				</p>
			) : null}
			<div className="flex gap-2">
				<Button className="flex-1" type="submit">
					{category ? `Save ${noun}` : `Create ${noun}`}
				</Button>
				<Button variant="outline" type="button" onClick={onCancel}>
					Cancel
				</Button>
			</div>
		</form>
	);
}
