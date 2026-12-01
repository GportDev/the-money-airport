import { useState } from "react";
import { toast } from "sonner";
import { PlanLineStatusBadge } from "@/components/budget/plan-line-status-badge";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Amount } from "@/components/ui/amount";
import { Button } from "@/components/ui/button";
import { InlineText } from "@/components/ui/inline-text";
import { PropertyList, PropertyRow } from "@/components/ui/property-list";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
	useSheetClose,
} from "@/components/ui/sheet";
import { useMarkLinePaid, useUnmarkLinePaid } from "@/hooks/use-budgets";
import { useDeleteForecastRow, useSetForecastAmounts } from "@/hooks/use-forecast";
import { centsToMajorUnits, formatMoney, majorUnitsToCents } from "@/lib/format";
import { cadenceLabel } from "@/lib/recurring";
import type { PlanLineMonth } from "@/types";

type Props = {
	line: PlanLineMonth;
	year: number;
	month: number;
	monthName: string;
	currency: string;
	onClose: () => void;
};

/** One plan line in one month: its amount, status, and Mark paid, Skip, or Delete. */
export function PlanLineDrawer({ line, year, month, monthName, currency, onClose }: Props) {
	const { sheet, close } = useSheetClose(onClose);
	const setAmounts = useSetForecastAmounts();
	const markPaid = useMarkLinePaid();
	const unmarkPaid = useUnmarkLinePaid();
	const remove = useDeleteForecastRow();
	const [isDeleteOpen, setDeleteOpen] = useState(false);
	const isBusy = setAmounts.isPending || markPaid.isPending || unmarkPaid.isPending;

	function savePlanned(value: string) {
		const amount = majorUnitsToCents(value);
		if (!Number.isFinite(amount) || amount < 0) {
			throw new Error("Enter a planned amount of 0 or more.");
		}
		return setAmounts.mutateAsync({ id: line.lineId, year, amounts: { [month]: amount } });
	}

	async function onTogglePaid() {
		const input = { lineId: line.lineId, year, month };
		try {
			if (line.isMarkedPaid) {
				await unmarkPaid.mutateAsync(input);
				toast.success(`${line.name} no longer marked paid`);
			} else {
				await markPaid.mutateAsync(input);
				toast.success(`${line.name} marked paid`);
			}
		} catch (_error) {
			toast.error(`Could not update ${line.name}`);
		}
	}

	async function onSkip() {
		try {
			await setAmounts.mutateAsync({ id: line.lineId, year, amounts: { [month]: 0 } });
			toast.success(`${line.name} skipped for ${monthName}`);
			close();
		} catch (_error) {
			toast.error(`Could not skip ${line.name}`);
		}
	}

	async function onDelete() {
		setDeleteOpen(false);
		try {
			await remove.mutateAsync(line.lineId);
			toast.success(`${line.name} deleted`);
			close();
		} catch (_error) {
			toast.error(`Could not delete ${line.name}`);
		}
	}

	const description = line.isRecurring && line.cadence ? cadenceLabel(line.cadence) : "Plan line";
	return (
		<Sheet open={sheet.open} onOpenChange={sheet.onOpenChange}>
			<SheetContent className="overflow-y-auto">
				<SheetHeader className="pr-12">
					<SheetTitle className="text-xl tracking-tight">{line.name}</SheetTitle>
					<SheetDescription>
						{description} · {monthName}
					</SheetDescription>
				</SheetHeader>
				<PropertyList className="mx-4">
					<PropertyRow label="Status">
						<PlanLineStatusBadge line={line} currency={currency} />
					</PropertyRow>
					<PropertyRow label="Planned">
						<InlineText
							aria-label="Planned"
							inputMode="decimal"
							placeholder="0.00"
							value={centsToMajorUnits(line.planned)}
							onCommit={savePlanned}
							className="amount -ml-2"
						/>
					</PropertyRow>
					<PropertyRow label={line.group === "income" ? "Received" : "Paid so far"}>
						<Amount>{formatMoney(line.actual, currency)}</Amount>
					</PropertyRow>
					<PropertyRow label="Still to come">
						<Amount>{formatMoney(line.remaining, currency)}</Amount>
					</PropertyRow>
				</PropertyList>
				<SheetFooter className="flex-wrap">
					{line.status !== "spending" ? (
						<Button type="button" disabled={isBusy} onClick={() => void onTogglePaid()}>
							{line.isMarkedPaid ? "Undo mark paid" : "Mark paid"}
						</Button>
					) : null}
					<Button variant="outline" type="button" disabled={isBusy} onClick={() => void onSkip()}>
						Skip this month
					</Button>
					<Button
						variant="danger-outline"
						type="button"
						disabled={remove.isPending}
						onClick={() => setDeleteOpen(true)}
					>
						Delete line
					</Button>
				</SheetFooter>
			</SheetContent>
			{isDeleteOpen ? (
				<ConfirmDialog
					title={`Delete ${line.name} from every month?`}
					onCancel={() => setDeleteOpen(false)}
					onConfirm={() => void onDelete()}
				/>
			) : null}
		</Sheet>
	);
}
