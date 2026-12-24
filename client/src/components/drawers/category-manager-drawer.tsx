import { useState } from "react";
import { CategoryPopover } from "@/components/categories/category-popover";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CategoryIcon } from "@/components/transactions/category-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/components/ui/sheet";
import { useCategories, useDeleteCategory } from "@/hooks/use-categories";
import { deleteCategoryQuestion } from "@/lib/categories";
import type { Category, CategoryKind } from "@/types";

const isPlain = (kind: CategoryKind) => (row: Category) => !row.isGroup && row.kind === kind;

const SECTIONS: { key: string; label: string; includes: (row: Category) => boolean }[] = [
	{ key: "expense", label: "Expense", includes: isPlain("expense") },
	{ key: "group", label: "Groups", includes: (row) => row.isGroup },
	{ key: "income", label: "Income", includes: isPlain("income") },
	{ key: "transfer", label: "Transfer", includes: isPlain("transfer") },
];

type Editing = { category: Category | null; anchor: HTMLElement };

export function CategoryManagerDrawer({ onClose }: { onClose: () => void }) {
	const categories = useCategories();
	const remove = useDeleteCategory();
	const [editing, setEditing] = useState<Editing | null>(null);
	const [pendingDelete, setPendingDelete] = useState<Category | null>(null);
	const rows = categories.data ?? [];

	return (
		<>
			{/* The Sheet is modal, so it steps aside while the confirm is up. */}
			<Sheet open={!pendingDelete} onOpenChange={(next) => !next && !pendingDelete && onClose()}>
				<SheetContent className="overflow-y-auto">
					<SheetHeader>
						<SheetTitle>Categories</SheetTitle>
						<SheetDescription>
							Deleting a Category moves its transactions to Uncategorized and removes its budget.
							Transfer categories mark money moving between your own accounts: it is not income or
							spending.
						</SheetDescription>
					</SheetHeader>
					<div className="flex flex-col gap-4 px-4 pb-6">
						<Button
							type="button"
							onClick={(event) => setEditing({ category: null, anchor: event.currentTarget })}
						>
							New category
						</Button>
						{SECTIONS.filter(({ includes }) => rows.some(includes)).map(
							({ key, label, includes }) => (
								<section key={key} aria-labelledby={`categories-${key}`}>
									<h3 id={`categories-${key}`} className="mb-1 text-sm font-medium">
										{label}
									</h3>
									<ul className="flex flex-col">
										{rows.filter(includes).map((row) => (
											<li
												key={row.id}
												className="flex items-center justify-between gap-2 border-b border-border py-2 text-sm"
											>
												<button
													type="button"
													className="flex min-w-0 flex-1 items-center gap-2 text-left transition-colors hover:text-primary"
													onClick={(event) =>
														setEditing({ category: row, anchor: event.currentTarget })
													}
												>
													<CategoryIcon icon={row.icon} />
													<span className="truncate">{row.name}</span>
													{row.isArchived ? <Badge>Archived</Badge> : null}
												</button>
												{row.isUncategorized ? (
													<span className="text-xs text-muted-foreground">Built in</span>
												) : (
													<button
														type="button"
														className="text-xs text-negative underline-offset-4 hover:underline"
														aria-label={`Delete ${row.name}`}
														onClick={() => setPendingDelete(row)}
													>
														Delete
													</button>
												)}
											</li>
										))}
									</ul>
								</section>
							),
						)}
						{editing ? (
							<CategoryPopover
								anchor={editing.anchor}
								category={editing.category}
								onClose={() => setEditing(null)}
							/>
						) : null}
					</div>
				</SheetContent>
			</Sheet>
			{pendingDelete ? (
				<ConfirmDialog
					title={deleteCategoryQuestion(pendingDelete)}
					onCancel={() => setPendingDelete(null)}
					onConfirm={() => {
						void remove.mutateAsync(pendingDelete.id).finally(() => setPendingDelete(null));
					}}
				/>
			) : null}
		</>
	);
}
