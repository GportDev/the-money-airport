import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { PayFromSelect } from "@/components/budget/pay-from-select";
import { CategoryCombobox } from "@/components/transactions/category-combobox";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
	useSheetClose,
} from "@/components/ui/sheet";
import { useCategories } from "@/hooks/use-categories";
import {
	useCreateForecastRow,
	useForecastSections,
	useSetForecastAmounts,
} from "@/hooks/use-forecast";
import { useCreateRecurring } from "@/hooks/use-recurring";
import { activeGroups } from "@/lib/categories";
import { majorUnitsToCents } from "@/lib/format";
import { groupOfCategory } from "@/lib/plan-lines";
import { CADENCE_OPTIONS } from "@/lib/recurring";
import type { Cadence } from "@/types";

type Props = {
	year: number;
	month: number;
	monthName: string;
	onClose: () => void;
};

type Draft = {
	name: string;
	categoryId: string | null;
	day: string;
	amount: string;
	bankAccountId: string | null;
	isRecurring: boolean;
	cadence: Cadence;
	isEveryMonth: boolean;
};

function dayError(day: string) {
	if (day === "") return null;
	const value = Number(day);
	return Number.isInteger(value) && value >= 1 && value <= 31 ? null : "Pick a day from 1 to 31.";
}

function draftError(draft: Draft, cents: number) {
	if (draft.name.trim() === "") return "Enter a name.";
	if (!draft.categoryId) return "Pick a Category.";
	if (!Number.isFinite(cents) || cents <= 0) return "Enter an amount above 0.";
	if (draft.isRecurring && draft.cadence !== "weekly" && draft.day === "") {
		return "Pick the day it is due.";
	}
	return dayError(draft.day);
}

/** Adds a plan line: a bill, income, or spending, Recurring or for this month (or every month). */
export function AddPlanLineDrawer({ year, month, monthName, onClose }: Props) {
	const { sheet, close } = useSheetClose(onClose);
	const categories = useCategories();
	const sections = useForecastSections(year);
	const createRow = useCreateForecastRow();
	const setAmounts = useSetForecastAmounts();
	const createRecurring = useCreateRecurring();
	const [draft, setDraft] = useState<Draft>({
		name: "",
		categoryId: null,
		day: "",
		amount: "",
		bankAccountId: null,
		isRecurring: false,
		cadence: "monthly",
		isEveryMonth: false,
	});
	const [error, setError] = useState<string | null>(null);
	const isBusy = createRow.isPending || setAmounts.isPending || createRecurring.isPending;
	const patch = (next: Partial<Draft>) => setDraft((current) => ({ ...current, ...next }));

	async function addRecurring(cents: number) {
		const day = String(draft.day === "" ? 1 : Number(draft.day)).padStart(2, "0");
		await createRecurring.mutateAsync({
			merchantName: draft.name.trim(),
			amount: cents,
			cadence: draft.cadence,
			nextDate: `${year}-${String(month).padStart(2, "0")}-${day}`,
			categoryId: draft.categoryId,
			bankAccountId: draft.bankAccountId,
		});
	}

	async function addLine(cents: number) {
		const category = categories.data?.find((item) => item.id === draft.categoryId);
		const group = category ? groupOfCategory(category) : "flexible";
		const section = sections.data?.find((item) => item.key === group);
		if (!section) throw new Error("No plan group");
		const row = await createRow.mutateAsync({
			sectionId: section.id,
			name: draft.name.trim(),
			categoryId: draft.categoryId,
			dayOfMonth: draft.day === "" ? null : Number(draft.day),
			bankAccountId: draft.bankAccountId,
			goalId: null,
		});
		await setAmounts.mutateAsync({
			id: row.id,
			year,
			amounts: { [month]: cents },
			copyToAll: draft.isEveryMonth,
		});
	}

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		const cents = majorUnitsToCents(draft.amount);
		const problem = draftError(draft, cents);
		setError(problem);
		if (problem) return;
		try {
			if (draft.isRecurring) await addRecurring(cents);
			else await addLine(cents);
			toast.success(`${draft.name.trim()} added`);
			close();
		} catch (_error) {
			toast.error("Could not add the line");
		}
	}

	return (
		<Sheet open={sheet.open} onOpenChange={sheet.onOpenChange}>
			<SheetContent className="overflow-y-auto">
				<SheetHeader>
					<SheetTitle>Add line</SheetTitle>
					<SheetDescription>A bill, income, or spending you plan for {monthName}.</SheetDescription>
				</SheetHeader>
				<form id="add-plan-line-form" className="flex flex-col gap-4 px-4" onSubmit={onSubmit}>
					<label className="flex flex-col gap-1 text-sm" htmlFor="plan-line-name">
						Name
						<Input
							id="plan-line-name"
							value={draft.name}
							maxLength={200}
							onChange={(event) => patch({ name: event.target.value })}
						/>
					</label>
					<div className="flex flex-col gap-1 text-sm">
						<label htmlFor="plan-line-category">Category</label>
						<CategoryCombobox
							id="plan-line-category"
							value={draft.categoryId}
							onValueChange={(next) => patch({ categoryId: next })}
							groups={activeGroups(categories.data ?? [])}
						/>
					</div>
					<label className="flex flex-col gap-1 text-sm" htmlFor="plan-line-amount">
						Amount
						<Input
							id="plan-line-amount"
							type="number"
							inputMode="decimal"
							min="0.01"
							step="0.01"
							placeholder="0.00"
							value={draft.amount}
							onChange={(event) => patch({ amount: event.target.value })}
						/>
					</label>
					<label className="flex flex-col gap-1 text-sm" htmlFor="plan-line-day">
						Day of month
						<Input
							id="plan-line-day"
							type="number"
							inputMode="numeric"
							min="1"
							max="31"
							placeholder="Any day"
							value={draft.day}
							onChange={(event) => patch({ day: event.target.value })}
						/>
					</label>
					<PayFromSelect
						value={draft.bankAccountId}
						onChange={(next) => patch({ bankAccountId: next })}
					/>
					<label className="flex items-center gap-2 text-sm" htmlFor="plan-line-recurring">
						<Checkbox
							id="plan-line-recurring"
							checked={draft.isRecurring}
							onCheckedChange={(checked) => patch({ isRecurring: checked === true })}
						/>
						Recurring
					</label>
					{draft.isRecurring ? (
						<Segmented
							aria-label="Cadence"
							value={draft.cadence}
							options={CADENCE_OPTIONS}
							onValueChange={(cadence) => patch({ cadence })}
							className="self-start"
						/>
					) : (
						<label className="flex items-center gap-2 text-sm" htmlFor="plan-line-every-month">
							<Checkbox
								id="plan-line-every-month"
								checked={draft.isEveryMonth}
								onCheckedChange={(checked) => patch({ isEveryMonth: checked === true })}
							/>
							Every month of {year}
						</label>
					)}
					{error ? (
						<p role="alert" className="text-sm text-negative">
							{error}
						</p>
					) : null}
				</form>
				<SheetFooter>
					<Button form="add-plan-line-form" type="submit" disabled={isBusy}>
						{isBusy ? "Adding…" : "Add line"}
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}
