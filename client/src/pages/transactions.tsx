import {
	Columns3,
	ListChecks,
	ListFilter,
	Plus,
	Search,
	Settings2,
	SquareCheck,
} from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { BulkEditDrawer } from "@/components/drawers/bulk-edit-drawer";
import { CategoryManagerDrawer } from "@/components/drawers/category-manager-drawer";
import { RulesDrawer } from "@/components/drawers/rules-drawer";
import { TransactionDrawer } from "@/components/drawers/transaction-drawer";
import { NothingMarked } from "@/components/household/nothing-marked";
import { PersonPicker } from "@/components/household/person-picker";
import { PageHeader } from "@/components/layout/page-header";
import { FeedState } from "@/components/transactions/feed-state";
import { NoMatchingTransactions } from "@/components/transactions/no-matching-transactions";
import { NoTransactions } from "@/components/transactions/no-transactions";
import { SplitDialog } from "@/components/transactions/split/split-dialog";
import { type FeedColumns, TransactionFeed } from "@/components/transactions/transaction-feed";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { Toolbar, ToolbarDivider } from "@/components/ui/toolbar";
import { useAccounts } from "@/hooks/use-accounts";
import { useCategories } from "@/hooks/use-categories";
import { usePersonView } from "@/hooks/use-person-view";
import { useRowFlash } from "@/hooks/use-row-flash";
import { useDeleteTransaction, useTransactionFeed } from "@/hooks/use-transactions";
import { cn } from "@/lib/cn";
import { majorUnitsToCents } from "@/lib/format";
import { toggled } from "@/lib/toggled";
import type { TransactionDetail, TransactionFilters } from "@/types";

const TABS = [
	{ key: "all", label: "All" },
	{ key: "receipts", label: "Receipts" },
	{ key: "retail", label: "Retail Sync" },
] as const;

const PANEL_PARAMS = ["account", "category", "pending", "min", "max", "from", "to", "person"];
const FILTER_PARAMS = ["search", ...PANEL_PARAMS];

function filtersFromParams(params: URLSearchParams): TransactionFilters {
	const pending = params.get("pending");
	const min = params.get("min");
	const max = params.get("max");
	return {
		search: params.get("search") ?? undefined,
		accountIds: params.getAll("account"),
		categoryIds: params.getAll("category"),
		pending: pending === "pending" ? true : pending === "posted" ? false : undefined,
		amountMin: min ? Math.abs(majorUnitsToCents(min)) : undefined,
		amountMax: max ? Math.abs(majorUnitsToCents(max)) : undefined,
		dateFrom: params.get("from") ?? undefined,
		dateTo: params.get("to") ?? undefined,
	};
}

export function TransactionsPage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const tab = searchParams.get("tab") ?? "all";
	const view = usePersonView();
	const filters = useMemo(
		() => ({ ...filtersFromParams(searchParams), person: view.person }),
		[searchParams, view.person],
	);
	const feed = useTransactionFeed(filters);
	const remove = useDeleteTransaction();
	const [searchInput, setSearchInput] = useState(filters.search ?? "");
	const [drawer, setDrawer] = useState<"closed" | "add" | string>("closed");
	const [filtersOpen, setFiltersOpen] = useState(false);
	const [columnsOpen, setColumnsOpen] = useState(false);
	const [categoriesOpen, setCategoriesOpen] = useState(false);
	const [rulesOpen, setRulesOpen] = useState(false);
	const [columns, setColumns] = useState<FeedColumns>({ category: true, account: true });
	const [selecting, setSelecting] = useState(false);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [bulkOpen, setBulkOpen] = useState(false);
	const [pendingDelete, setPendingDelete] = useState<TransactionDetail | null>(null);
	const [splitId, setSplitId] = useState<string | null>(null);
	const { flashIds, flash } = useRowFlash();
	const changedInDrawer = useRef(new Set<string>());

	function patchParams(mutate: (next: URLSearchParams) => void) {
		setSearchParams(
			(current) => {
				const next = new URLSearchParams(current);
				mutate(next);
				return next;
			},
			{ replace: true },
		);
	}

	// Reads the URL as it is when the wait ends, so a filter picked meanwhile is not undone.
	const searchFor = useEffectEvent((value: string) => {
		patchParams((params) => {
			if (value) {
				params.set("search", value);
			} else {
				params.delete("search");
			}
		});
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: an effect event is never a dependency
	useEffect(() => {
		const handle = window.setTimeout(() => searchFor(searchInput.trim()), 300);
		return () => window.clearTimeout(handle);
	}, [searchInput]);

	const items = useMemo(() => feed.data?.pages.flatMap((page) => page.data) ?? [], [feed.data]);
	const activeFilterCount =
		(filters.accountIds?.length ?? 0) +
		(filters.categoryIds?.length ?? 0) +
		(filters.pending !== undefined ? 1 : 0) +
		(filters.amountMin !== undefined || filters.amountMax !== undefined ? 1 : 0) +
		(filters.dateFrom || filters.dateTo ? 1 : 0) +
		(filters.person ? 1 : 0);
	const isOnlyPerson = Boolean(filters.person) && activeFilterCount === 1 && !filters.search;

	function clearFilters() {
		setSearchInput("");
		patchParams((params) => {
			for (const key of FILTER_PARAMS) params.delete(key);
		});
	}

	function stopSelecting() {
		setSelecting(false);
		setSelected(new Set());
	}

	return (
		<>
			<PageHeader title="Transactions">
				<Button type="button" onClick={() => setDrawer("add")}>
					<Plus aria-hidden className="size-4" />
					Add
				</Button>
			</PageHeader>
			<nav aria-label="Transaction views" className="mb-4 flex gap-1 border-b border-border">
				{TABS.map((item) => (
					<button
						key={item.key}
						type="button"
						aria-current={tab === item.key ? "page" : undefined}
						className={cn(
							"-mb-px border-b-2 px-3 py-2 text-sm transition-colors hover:text-foreground",
							tab === item.key
								? "border-primary font-medium"
								: "border-transparent text-muted-foreground",
						)}
						onClick={() =>
							patchParams((params) => {
								if (item.key === "all") params.delete("tab");
								else params.set("tab", item.key);
							})
						}
					>
						{item.label}
					</button>
				))}
			</nav>
			{tab === "all" ? (
				<>
					<Toolbar aria-label="Transaction filters">
						<label className="relative flex min-w-36 flex-1 items-center" htmlFor="tx-search">
							<span className="sr-only">Search transactions</span>
							<Search
								aria-hidden
								className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
							/>
							<Input
								id="tx-search"
								type="search"
								placeholder="Search"
								className="h-8 w-full border-transparent bg-transparent pl-9 hover:border-transparent focus-visible:bg-card"
								value={searchInput}
								onChange={(event) => setSearchInput(event.target.value)}
							/>
						</label>
						<ToolbarDivider />
						<PersonPicker view={view} />
						<Button variant="ghost" size="sm" type="button" onClick={() => setFiltersOpen(true)}>
							<ListFilter aria-hidden className="size-3.5" />
							Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
						</Button>
						<Button variant="ghost" size="sm" type="button" onClick={() => setColumnsOpen(true)}>
							<Columns3 aria-hidden className="size-3.5" />
							Columns
						</Button>
						{selecting ? (
							<>
								<Button
									size="sm"
									type="button"
									disabled={selected.size === 0}
									onClick={() => setBulkOpen(true)}
								>
									Edit {selected.size}
								</Button>
								<Button variant="ghost" size="sm" type="button" onClick={stopSelecting}>
									Cancel
								</Button>
							</>
						) : (
							<Button variant="ghost" size="sm" type="button" onClick={() => setSelecting(true)}>
								<SquareCheck aria-hidden className="size-3.5" />
								Edit multiple
							</Button>
						)}
					</Toolbar>
					<FeedState
						feed={feed}
						isEmpty={items.length === 0}
						empty={
							isOnlyPerson ? (
								<NothingMarked view={view} />
							) : activeFilterCount > 0 || filters.search ? (
								<NoMatchingTransactions onClear={clearFilters} />
							) : (
								<NoTransactions
									title="No transactions yet."
									description="Connect an account or add one by hand."
									onAdd={() => setDrawer("add")}
								/>
							)
						}
					>
						<TransactionFeed
							items={items}
							hasNextPage={feed.hasNextPage}
							isFetchingNextPage={feed.isFetchingNextPage}
							fetchNextPage={() => void feed.fetchNextPage()}
							onOpen={(item) => setDrawer(item.id)}
							onSplit={(item) => setSplitId(item.id)}
							flashIds={flashIds}
							columns={columns}
							selecting={selecting}
							selected={selected}
							onToggle={(id) => setSelected((current) => toggled(current, id))}
						/>
					</FeedState>
				</>
			) : (
				<p className="py-10 text-center text-sm text-muted-foreground">
					{tab === "receipts"
						? "Receipts are not available yet."
						: "Retail Sync is not available yet."}
				</p>
			)}

			{filtersOpen ? (
				<FiltersPanel
					params={searchParams}
					onPatch={patchParams}
					onManageCategories={() => {
						setFiltersOpen(false);
						setCategoriesOpen(true);
					}}
					onManageRules={() => {
						setFiltersOpen(false);
						setRulesOpen(true);
					}}
					onClose={() => setFiltersOpen(false)}
				/>
			) : null}
			{columnsOpen ? (
				<div
					role="dialog"
					aria-label="Columns"
					className="fixed inset-y-0 right-0 left-16 z-40 flex items-start justify-end bg-black/20 p-6 pt-24 desk:left-60"
				>
					<div className="flex w-60 flex-col gap-3 rounded-xl border border-border bg-card p-4">
						<label className="flex items-center gap-2 text-sm">
							<input
								type="checkbox"
								checked={columns.category}
								onChange={(event) =>
									setColumns((current) => ({ ...current, category: event.target.checked }))
								}
							/>
							Category
						</label>
						<label className="flex items-center gap-2 text-sm">
							<input
								type="checkbox"
								checked={columns.account}
								onChange={(event) =>
									setColumns((current) => ({ ...current, account: event.target.checked }))
								}
							/>
							Account
						</label>
						<Button variant="outline" type="button" onClick={() => setColumnsOpen(false)}>
							Done
						</Button>
					</div>
				</div>
			) : null}
			{drawer !== "closed" ? (
				<TransactionDrawer
					key={drawer}
					transactionId={drawer === "add" ? null : drawer}
					onClose={() => {
						setDrawer("closed");
						flash(changedInDrawer.current);
						changedInDrawer.current = new Set();
					}}
					onChanged={(id) => changedInDrawer.current.add(id)}
					onOpenSimilar={(id) => setDrawer(id)}
					onDelete={(transaction) => {
						setDrawer("closed");
						setPendingDelete(transaction);
					}}
				/>
			) : null}
			<SplitDialog
				transactionId={splitId}
				onClose={() => setSplitId(null)}
				onSaved={() => splitId && flash([splitId])}
			/>
			{categoriesOpen ? <CategoryManagerDrawer onClose={() => setCategoriesOpen(false)} /> : null}
			{rulesOpen ? <RulesDrawer onClose={() => setRulesOpen(false)} /> : null}
			{bulkOpen ? (
				<BulkEditDrawer
					transactionIds={[...selected]}
					onClose={() => setBulkOpen(false)}
					onDone={() => {
						setBulkOpen(false);
						flash(selected);
						stopSelecting();
					}}
				/>
			) : null}
			{pendingDelete ? (
				<ConfirmDialog
					title={`Delete ${pendingDelete.name}?`}
					onCancel={() => setPendingDelete(null)}
					onConfirm={() => {
						void remove.mutateAsync(pendingDelete.id).finally(() => setPendingDelete(null));
					}}
				/>
			) : null}
		</>
	);
}

function FiltersPanel({
	params,
	onPatch,
	onManageCategories,
	onManageRules,
	onClose,
}: {
	params: URLSearchParams;
	onPatch: (mutate: (next: URLSearchParams) => void) => void;
	onManageCategories: () => void;
	onManageRules: () => void;
	onClose: () => void;
}) {
	const accounts = useAccounts();
	const categories = useCategories();
	// The router commits URL changes in a transition, so controlled inputs bound to the URL
	// would snap back for a frame. Keep a local copy that updates at once and mirror it out.
	const [local, setLocal] = useState(() => new URLSearchParams(params));
	const accountIds = local.getAll("account");
	const categoryIds = local.getAll("category");

	function apply(mutate: (next: URLSearchParams) => void) {
		setLocal((current) => {
			const next = new URLSearchParams(current);
			mutate(next);
			return next;
		});
		onPatch(mutate);
	}

	function toggle(key: string, id: string, on: boolean) {
		apply((next) => {
			const values = next.getAll(key).filter((value) => value !== id);
			next.delete(key);
			for (const value of on ? [...values, id] : values) next.append(key, value);
		});
	}

	function setValue(key: string, value: string) {
		apply((next) => {
			if (value) next.set(key, value);
			else next.delete(key);
		});
	}

	return (
		<div
			role="dialog"
			aria-label="Filters"
			className="fixed inset-y-0 right-0 left-16 z-40 flex items-start justify-end bg-black/20 p-6 pt-24 desk:left-60"
		>
			<div className="flex max-h-[70vh] w-80 flex-col gap-4 overflow-y-auto rounded-xl border border-border bg-card p-4">
				<fieldset className="flex flex-col gap-1 text-sm">
					<legend className="mb-1 font-medium">Accounts</legend>
					{(accounts.data ?? []).map((account) => (
						<label key={account.id} className="flex items-center gap-2">
							<input
								type="checkbox"
								checked={accountIds.includes(account.id)}
								onChange={(event) => toggle("account", account.id, event.target.checked)}
							/>
							{account.name}
							{account.mask ? ` …${account.mask}` : ""}
						</label>
					))}
				</fieldset>
				<fieldset className="flex flex-col gap-1 text-sm">
					<legend className="mb-1 flex w-full items-center justify-between font-medium">
						Categories
					</legend>
					{(categories.data ?? []).map((category) => (
						<label key={category.id} className="flex items-center gap-2">
							<input
								type="checkbox"
								checked={categoryIds.includes(category.id)}
								onChange={(event) => toggle("category", category.id, event.target.checked)}
							/>
							{category.name}
						</label>
					))}
					<button
						type="button"
						className="mt-1 flex items-center gap-1 self-start text-sm text-muted-foreground underline hover:text-primary"
						onClick={onManageCategories}
					>
						<Settings2 aria-hidden className="size-4" />
						Manage categories
					</button>
					<button
						type="button"
						className="flex items-center gap-1 self-start text-sm text-muted-foreground underline hover:text-primary"
						onClick={onManageRules}
					>
						<ListChecks aria-hidden className="size-4" />
						Manage rules
					</button>
				</fieldset>
				<div className="flex flex-col gap-1 text-sm">
					<label htmlFor="filter-pending">Status</label>
					<SelectField
						id="filter-pending"
						value={local.get("pending") ?? ""}
						options={[
							{ value: "", label: "Any" },
							{ value: "pending", label: "Pending" },
							{ value: "posted", label: "Posted" },
						]}
						onValueChange={(value) => setValue("pending", value)}
					/>
				</div>
				<div className="grid grid-cols-2 gap-2">
					<label className="flex flex-col gap-1 text-sm" htmlFor="filter-min">
						Min amount
						<Input
							id="filter-min"
							inputMode="decimal"
							defaultValue={local.get("min") ?? ""}
							onBlur={(event) => setValue("min", event.target.value.trim())}
						/>
					</label>
					<label className="flex flex-col gap-1 text-sm" htmlFor="filter-max">
						Max amount
						<Input
							id="filter-max"
							inputMode="decimal"
							defaultValue={local.get("max") ?? ""}
							onBlur={(event) => setValue("max", event.target.value.trim())}
						/>
					</label>
					<label className="flex flex-col gap-1 text-sm" htmlFor="filter-from">
						From
						<Input
							id="filter-from"
							type="date"
							value={local.get("from") ?? ""}
							onChange={(event) => setValue("from", event.target.value)}
						/>
					</label>
					<label className="flex flex-col gap-1 text-sm" htmlFor="filter-to">
						To
						<Input
							id="filter-to"
							type="date"
							value={local.get("to") ?? ""}
							onChange={(event) => setValue("to", event.target.value)}
						/>
					</label>
				</div>
				<div className="flex gap-2">
					<Button
						variant="outline"
						className="flex-1"
						type="button"
						onClick={() =>
							apply((next) => {
								for (const key of PANEL_PARAMS) {
									next.delete(key);
								}
							})
						}
					>
						Clear
					</Button>
					<Button className="flex-1" type="button" onClick={onClose}>
						Done
					</Button>
				</div>
			</div>
		</div>
	);
}
