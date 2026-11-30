import { Plus } from "lucide-react";
import { Tabs } from "radix-ui";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { ForecastRowDrawer } from "@/components/drawers/forecast-row-drawer";
import { OneOffDrawer } from "@/components/drawers/one-off-drawer";
import { DebtView } from "@/components/forecast/debt-view";
import { MonthTransactionDrawer } from "@/components/forecast/month-transaction-drawer";
import { MonthView } from "@/components/forecast/month-view";
import { PlanSeedButtons } from "@/components/forecast/plan-seed-buttons";
import { YearView } from "@/components/forecast/year-view";
import { MonthNavigator } from "@/components/layout/month-navigator";
import { PageHeader } from "@/components/layout/page-header";
import { YearNavigator } from "@/components/layout/year-navigator";
import { Button } from "@/components/ui/button";
import { useForecastSections } from "@/hooks/use-forecast";
import {
	FORECAST_TABS,
	findPlanSource,
	isDebtKind,
	parseForecastTab,
	parseYear,
} from "@/lib/forecast";
import { parseMonth, shiftMonth } from "@/lib/month";
import { parseGranularity } from "@/lib/month-chart";
import type { ForecastMonthLine, ForecastRow, ForecastSection, OneOff } from "@/types";

/** A drawer is open on one section: an existing item, or null for a new one. */
type RowDrawer = { section: ForecastSection; row: ForecastRow | null; year: number } | null;
type OneOffDrawerState = { section: ForecastSection; oneOff: OneOff | null } | null;

export function ForecastPage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const tab = parseForecastTab(searchParams.get("tab"));
	const year = parseYear(searchParams.get("year"));
	const month = parseMonth(searchParams.get("month"));
	const [rowDrawer, setRowDrawer] = useState<RowDrawer>(null);
	const [oneOffDrawer, setOneOffDrawer] = useState<OneOffDrawerState>(null);
	const [transactionDrawer, setTransactionDrawer] = useState<string | null>(null);
	const monthSections = useForecastSections(month.year);

	function patchParams(mutate: (next: URLSearchParams) => void) {
		setSearchParams((current) => {
			const next = new URLSearchParams(current);
			mutate(next);
			return next;
		});
	}

	function openMonthLine(line: ForecastMonthLine) {
		if (line.source === "transaction") {
			setTransactionDrawer(line.transactionId);
			return;
		}
		if (isDebtKind(line.kind)) {
			patchParams((next) => next.set("tab", "debt"));
			return;
		}
		const found = findPlanSource(monthSections.data ?? [], line.sourceId);
		if (!found) {
			toast.error("Could not open this plan item. Try again in a moment.");
		} else if (found.row) {
			setRowDrawer({ section: found.section, row: found.row, year: month.year });
		} else {
			setOneOffDrawer({ section: found.section, oneOff: found.oneOff });
		}
	}

	function openMonthOf(date: string) {
		patchParams((next) => {
			next.set("tab", "month");
			next.set("month", date.slice(0, 7));
		});
	}

	return (
		<>
			<PageHeader title="Forecasting">
				{tab === "year" ? (
					<>
						<YearNavigator
							year={year}
							onShift={(delta) => patchParams((next) => next.set("year", String(year + delta)))}
						/>
						<PlanSeedButtons year={year} />
					</>
				) : tab === "month" ? (
					<>
						<MonthNavigator
							year={month.year}
							month={month.month}
							onShift={(delta) =>
								patchParams((next) => next.set("month", shiftMonth(month.year, month.month, delta)))
							}
						/>
						<Button type="button" onClick={() => setTransactionDrawer("add")}>
							<Plus aria-hidden className="size-4" />
							Add
						</Button>
					</>
				) : null}
			</PageHeader>

			<Tabs.Root
				value={tab}
				onValueChange={(next) =>
					patchParams((params) => {
						if (next === "month") params.delete("tab");
						else params.set("tab", next);
					})
				}
			>
				<Tabs.List
					aria-label="Forecast view"
					className="mb-4 inline-flex rounded-md bg-foreground/5 p-0.5 text-sm"
				>
					{FORECAST_TABS.map((option) => (
						<Tabs.Trigger
							key={option.value}
							value={option.value}
							className="rounded px-3 py-1 text-muted-foreground transition-colors hover:text-foreground data-[state=active]:bg-card data-[state=active]:font-medium data-[state=active]:text-foreground"
						>
							{option.label}
						</Tabs.Trigger>
					))}
				</Tabs.List>
				<Tabs.Content value="year">
					<YearView
						year={year}
						onAddRow={(section) => setRowDrawer({ section, row: null, year })}
						onOpenRow={(section, row) => setRowDrawer({ section, row, year })}
						onAddOneOff={(section) => setOneOffDrawer({ section, oneOff: null })}
						onOpenOneOff={(section, oneOff) => setOneOffDrawer({ section, oneOff })}
						onSelectShortfall={openMonthOf}
						onOpenDebt={() => patchParams((next) => next.set("tab", "debt"))}
					/>
				</Tabs.Content>
				<Tabs.Content value="month">
					<MonthView
						year={month.year}
						month={month.month}
						granularity={parseGranularity(searchParams.get("view"))}
						onGranularityChange={(granularity) =>
							patchParams((next) => {
								if (granularity === "weekly") next.set("view", "weekly");
								else next.delete("view");
							})
						}
						currency={searchParams.get("currency")}
						onCurrencyChange={(currency) => patchParams((next) => next.set("currency", currency))}
						onOpenLine={openMonthLine}
						onAddTransaction={() => setTransactionDrawer("add")}
					/>
				</Tabs.Content>
				<Tabs.Content value="debt">
					<DebtView />
				</Tabs.Content>
			</Tabs.Root>

			{rowDrawer ? (
				<ForecastRowDrawer
					key={rowDrawer.row?.id ?? `new-${rowDrawer.section.id}`}
					section={rowDrawer.section}
					row={rowDrawer.row}
					year={rowDrawer.year}
					onClose={() => setRowDrawer(null)}
				/>
			) : null}
			{transactionDrawer ? (
				<MonthTransactionDrawer
					transactionId={transactionDrawer}
					onClose={() => setTransactionDrawer(null)}
					onOpenOther={setTransactionDrawer}
				/>
			) : null}
			{oneOffDrawer ? (
				<OneOffDrawer
					key={oneOffDrawer.oneOff?.id ?? `new-${oneOffDrawer.section.id}`}
					section={oneOffDrawer.section}
					oneOff={oneOffDrawer.oneOff}
					onClose={() => setOneOffDrawer(null)}
				/>
			) : null}
		</>
	);
}
