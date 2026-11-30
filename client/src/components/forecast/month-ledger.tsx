import { Fragment } from "react";
import { MonthBalanceRow } from "@/components/forecast/month-balance-row";
import { MonthLedgerDay } from "@/components/forecast/month-ledger-day";
import { Button } from "@/components/ui/button";
import type { ForecastMonth, ForecastMonthLine } from "@/types";

type Props = {
	month: ForecastMonth;
	isCurrentMonth: boolean;
	highlightDate: string | null;
	onOpenLine: (line: ForecastMonthLine) => void;
	onJumpToToday: () => void;
};

/** Opening balance, every dated in and out with the balance after it, closing balance. */
export function MonthLedger({
	month,
	isCurrentMonth,
	highlightDate,
	onOpenLine,
	onJumpToToday,
}: Props) {
	const currency = month.baseCurrency;
	const firstProjected = month.days.findIndex((day) => day.isProjected);
	const hasPast = firstProjected !== 0 && month.days.length > 0;
	return (
		<section
			aria-labelledby="month-ledger-heading"
			className="rounded-xl border border-border bg-card p-2"
		>
			<div className="flex items-center justify-between gap-3 px-3 pt-2 pb-1">
				<h2 id="month-ledger-heading" className="text-[15px] font-semibold">
					Every in and out
				</h2>
				{isCurrentMonth ? (
					<Button type="button" variant="ghost" size="sm" onClick={onJumpToToday}>
						Jump to today
					</Button>
				) : null}
			</div>
			<MonthBalanceRow label="Opening balance" cents={month.openingBalance} currency={currency} />
			{month.days.map((day, index) => (
				<Fragment key={day.date}>
					{index === firstProjected && hasPast ? <TodayDivider /> : null}
					<MonthLedgerDay
						day={day}
						currency={currency}
						safetyBuffer={month.safetyBuffer}
						isHighlighted={highlightDate === day.date}
						onOpenLine={onOpenLine}
					/>
				</Fragment>
			))}
			<MonthBalanceRow label="Closing balance" cents={month.closingBalance} currency={currency} />
		</section>
	);
}

function TodayDivider() {
	return (
		<p
			id="ledger-today"
			className="flex scroll-mt-24 items-center gap-3 px-3 py-2 text-xs font-medium text-primary"
		>
			<span aria-hidden className="h-px flex-1 bg-primary/40" />
			Today
			<span aria-hidden className="h-px flex-1 bg-primary/40" />
		</p>
	);
}
