import { addDays } from "./dates";
import type {
	ForecastMonth,
	ForecastMonthDay,
	ForecastMonthItem,
	ForecastMonthLine,
} from "./forecast.types";
import type { ActualLine } from "./month-actuals";
import type { PlanItem } from "./projection";
import type { PlanRun } from "./projection.service";

type MonthInput = {
	run: PlanRun;
	start: string;
	end: string;
	/** Operating cash Transactions from `start` through the earlier of `end` and today. */
	actuals: ActualLine[];
	/** Net Operating cash movement after `end` through today (0 when `end` is not past). */
	netAfterMonth: number;
};

type Totals = ForecastMonth["totals"];

/**
 * One timeline for the month: Transactions through today, plan items after. Balances walk back
 * from today's Operating cash for past days and follow the projection after today, so every
 * line's balance is the one before it plus its amount.
 */
export function buildMonth(input: MonthInput): ForecastMonth {
	const { run, start, end } = input;
	const opening = openingBalance(input);
	const actualsByDate = groupBy(input.actuals, (line) => line.date);
	const names = accountNames(run);
	const totals: Totals = { inActual: 0, inPlanned: 0, outActual: 0, outPlanned: 0 };
	const series: ForecastMonth["series"] = [];
	const days: ForecastMonthDay[] = [];
	let balance = opening;

	for (let date = start; date <= end; date = addDays(date, 1)) {
		const isProjected = date > run.today;
		const lines: ForecastMonthLine[] = [];
		for (const entry of isProjected
			? plannedOn(run, date, names)
			: (actualsByDate.get(date) ?? [])) {
			balance += entry.amount;
			lines.push({ ...lineOf(entry, isProjected), balanceAfter: balance });
			count(totals, entry.amount, isProjected);
		}
		series.push({ date, value: balance, projected: isProjected });
		if (lines.length > 0) days.push(dayOf(date, lines, balance, isProjected));
	}

	return {
		baseCurrency: run.baseCurrency,
		currency: run.currency,
		operatingCurrencies: run.operatingCurrencies,
		safetyBuffer: run.safetyBuffer,
		openingBalance: opening,
		closingBalance: balance,
		series,
		lowPoint: lowestOf(series, start, opening),
		shortfalls: run.projection.shortfalls.filter((entry) =>
			entry.date.startsWith(start.slice(0, 7)),
		),
		totals,
		days,
		cardsMissingDueDate: missingDueDates(run),
		omittedCurrencies: run.omittedCurrencies,
		remittance: null,
	};
}

function openingBalance({ run, start, end, actuals, netAfterMonth }: MonthInput) {
	if (start > run.today) {
		const dayBefore = addDays(start, -1);
		if (dayBefore === run.today) return run.current.cash;
		return run.projection.days.find((day) => day.date === dayBefore)?.cash ?? run.current.cash;
	}
	const endOfActuals = end < run.today ? run.current.cash - netAfterMonth : run.current.cash;
	return endOfActuals - actuals.reduce((sum, line) => sum + line.amount, 0);
}

/** Projection items that move Operating cash that day; card spend and zero items are left out. */
function plannedOn(run: PlanRun, date: string, names: Map<string, string>): ForecastMonthItem[] {
	const day = run.projection.days.find((entry) => entry.date === date);
	return (day?.items ?? [])
		.filter((item) => !item.cardId && item.amount !== 0)
		.map((item) => monthItem(item, names));
}

function lineOf(entry: ActualLine | ForecastMonthItem, isProjected: boolean) {
	if (isProjected) return { source: "plan" as const, ...(entry as ForecastMonthItem) };
	const { date: _date, ...actual } = entry as ActualLine;
	return { source: "transaction" as const, ...actual };
}

function count(totals: Totals, amount: number, isProjected: boolean) {
	if (amount > 0) {
		if (isProjected) totals.inPlanned += amount;
		else totals.inActual += amount;
	} else if (isProjected) {
		totals.outPlanned -= amount;
	} else {
		totals.outActual -= amount;
	}
}

function dayOf(
	date: string,
	lines: ForecastMonthLine[],
	balanceAfter: number,
	isProjected: boolean,
): ForecastMonthDay {
	const inflow = lines.reduce((sum, line) => sum + Math.max(0, line.amount), 0);
	const outflow = lines.reduce((sum, line) => sum - Math.min(0, line.amount), 0);
	return {
		date,
		in: inflow,
		out: outflow,
		net: inflow - outflow,
		balanceAfter,
		isProjected,
		lines,
	};
}

function lowestOf(series: ForecastMonth["series"], start: string, opening: number) {
	const lowest = series.reduce<{ date: string; value: number } | null>(
		(low, point) => (!low || point.value < low.value ? point : low),
		null,
	);
	return lowest ? { date: lowest.date, value: lowest.value } : { date: start, value: opening };
}

function accountNames(run: PlanRun) {
	return new Map(run.liabilities.map((entry) => [entry.account.id, entry.account.name]));
}

/** Card and loan payments read as "<BankAccount> payment"; Payback lists its split by name. */
export function monthItem(item: PlanItem, names: Map<string, string>): ForecastMonthItem {
	const accountName = item.sourceId ? names.get(item.sourceId) : undefined;
	const isDebtPayment = item.kind === "card_payment" || item.kind === "loan_payment";
	return {
		kind: item.kind,
		name: isDebtPayment && accountName ? `${accountName} payment` : item.name,
		amount: item.amount,
		sourceId: item.sourceId,
		...(item.dueDate ? { dueDate: item.dueDate } : {}),
		...(item.isLate ? { isLate: true } : {}),
		...(item.split
			? {
					split: item.split.map((part) => ({
						bankAccountId: part.id,
						name: names.get(part.id) ?? "",
						amount: part.amount,
					})),
				}
			: {}),
	};
}

function missingDueDates(run: PlanRun) {
	const missing = new Set(run.cardsMissingDueDate);
	return run.liabilities
		.filter((entry) => missing.has(entry.account.id))
		.map((entry) => ({ bankAccountId: entry.account.id, name: entry.account.name }));
}

function groupBy<T>(items: T[], keyOf: (item: T) => string) {
	const groups = new Map<string, T[]>();
	for (const item of items) {
		const key = keyOf(item);
		groups.set(key, [...(groups.get(key) ?? []), item]);
	}
	return groups;
}
