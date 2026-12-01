import { merchantKey } from "../recurring/detection";
import { addDays } from "./dates";

export type LineStatus = "paid" | "late" | "upcoming" | "spending";

/** A plan line as status matching sees one month of it. Money in Base cents. */
export type StatusLine = {
	id: string;
	categoryId: string | null;
	/** Unsigned plan for the month. */
	planned: number;
	/** +1 Money in (income), −1 Money out. */
	direction: 1 | -1;
	/** Savings lines match Savings Transfer Transactions, Transfers included. */
	isSavings: boolean;
	/** Recurring lines match this merchant instead of the Category. */
	merchant: string | null;
	bankAccountId: string | null;
	/** Scheduled dates this month; empty for a no-day (spending) line. */
	dueDates: string[];
	isMarkedPaid: boolean;
};

export type StatusTransaction = {
	id: string;
	date: string;
	/** Base cents, signed. */
	amount: number;
	merchant: string;
	bankAccountId: string | null;
	categoryId: string | null;
	isTransfer: boolean;
};

/** Category id → the month's net Base cents, Transfers kept apart. */
export type CategoryTotals = Map<string, { net: number; transferNet: number }>;

export type LineMonthStatus = {
	lineId: string;
	status: LineStatus;
	actual: number;
	remaining: number;
	/** The first scheduled date not yet paid, or the first one when all are. */
	dueDate: string | null;
	matchedTransactionIds: string[];
};

/** Same tolerances One-offs match with: within 7 days, amount within 10%. */
export const MATCH_DAYS = 7;
const AMOUNT_TOLERANCE = 0.1;
const DAY_MS = 86_400_000;

type MonthInput = {
	lines: StatusLine[];
	transactions: StatusTransaction[];
	categoryTotals: CategoryTotals;
	month: string;
	today: string;
};

/** How much of each line is done this month and how much is still to come (CAP-98). */
export function lineStatuses(input: MonthInput): Map<string, LineMonthStatus> {
	const used = new Set<string>();
	const statuses = new Map<string, LineMonthStatus>();
	const dated = input.lines
		.filter((line) => line.dueDates.length > 0)
		.sort((a, b) => (a.dueDates[0] ?? "").localeCompare(b.dueDates[0] ?? ""));
	for (const line of dated) {
		statuses.set(line.id, datedStatus(line, input.transactions, used, input.today));
	}
	const matchedInMonth = input.transactions.filter(
		(tx) => used.has(tx.id) && tx.date.startsWith(input.month),
	);
	for (const status of spendingStatuses(input, matchedInMonth)) {
		statuses.set(status.lineId, status);
	}
	return statuses;
}

function datedStatus(
	line: StatusLine,
	transactions: StatusTransaction[],
	used: Set<string>,
	today: string,
): LineMonthStatus {
	const first = line.dueDates[0] ?? null;
	if (line.isMarkedPaid) {
		return paid(line, line.planned, [], first);
	}
	const share = Math.round(line.planned / line.dueDates.length);
	const matched: StatusTransaction[] = [];
	const unpaid: string[] = [];
	for (const dueDate of line.dueDates) {
		const tx = bestMatch(line, share, dueDate, transactions, used);
		if (tx) {
			used.add(tx.id);
			matched.push(tx);
		} else {
			unpaid.push(dueDate);
		}
	}
	const actual = matched.reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
	const ids = matched.map((tx) => tx.id);
	const nextUnpaid = unpaid[0];
	if (!nextUnpaid) return paid(line, actual, ids, first);
	return {
		lineId: line.id,
		status: nextUnpaid < today ? "late" : "upcoming",
		actual,
		remaining: Math.max(0, line.planned - share * matched.length),
		dueDate: nextUnpaid,
		matchedTransactionIds: ids,
	};
}

function paid(line: StatusLine, actual: number, ids: string[], dueDate: string | null) {
	return {
		lineId: line.id,
		status: "paid" as const,
		actual,
		remaining: 0,
		dueDate,
		matchedTransactionIds: ids,
	};
}

/** The unused Transaction closest to the due date, then closest in amount. */
function bestMatch(
	line: StatusLine,
	share: number,
	dueDate: string,
	transactions: StatusTransaction[],
	used: Set<string>,
) {
	const window = { from: addDays(dueDate, -MATCH_DAYS), through: addDays(dueDate, MATCH_DAYS) };
	const candidates = transactions.filter(
		(tx) =>
			!used.has(tx.id) &&
			tx.date >= window.from &&
			tx.date <= window.through &&
			Math.sign(tx.amount) === line.direction &&
			(line.merchant ? matchesMerchant(line, tx) : matchesCategory(line, share, tx)),
	);
	const distance = (tx: StatusTransaction) =>
		Math.abs(Date.parse(tx.date) - Date.parse(dueDate)) / DAY_MS;
	return candidates.sort(
		(a, b) =>
			distance(a) - distance(b) ||
			Math.abs(Math.abs(a.amount) - share) - Math.abs(Math.abs(b.amount) - share),
	)[0];
}

function matchesMerchant(line: StatusLine, tx: StatusTransaction) {
	return (
		merchantKey(tx.merchant) === merchantKey(line.merchant ?? "") &&
		(line.bankAccountId === null || tx.bankAccountId === line.bankAccountId)
	);
}

function matchesCategory(line: StatusLine, share: number, tx: StatusTransaction) {
	return (
		tx.categoryId === line.categoryId &&
		(line.isSavings || !tx.isTransfer) &&
		Math.abs(Math.abs(tx.amount) - share) <= share * AMOUNT_TOLERANCE
	);
}

/**
 * No-day lines in a Category share its actual for the month, less what its paid dated lines
 * took; what's left of their plan splits by their planned amounts.
 */
function spendingStatuses(input: MonthInput, matchedInMonth: StatusTransaction[]) {
	const byCategory = new Map<string | null, StatusLine[]>();
	for (const line of input.lines.filter((entry) => entry.dueDates.length === 0)) {
		byCategory.set(line.categoryId, [...(byCategory.get(line.categoryId) ?? []), line]);
	}
	const statuses: LineMonthStatus[] = [];
	for (const [categoryId, lines] of byCategory) {
		const actual = categoryId
			? Math.max(
					0,
					categoryActual(input.categoryTotals, categoryId, lines) -
						takenBy(matchedInMonth, categoryId),
				)
			: 0;
		const planned = lines.reduce((sum, line) => sum + line.planned, 0);
		const actualShares = split(actual, lines);
		const remainingShares = split(Math.max(0, planned - actual), lines);
		lines.forEach((line, index) => {
			statuses.push({
				lineId: line.id,
				status: "spending",
				actual: actualShares[index] ?? 0,
				remaining: remainingShares[index] ?? 0,
				dueDate: null,
				matchedTransactionIds: [],
			});
		});
	}
	return statuses;
}

function categoryActual(totals: CategoryTotals, categoryId: string, lines: StatusLine[]) {
	const entry = totals.get(categoryId);
	const sample = lines[0];
	if (!entry || !sample) return 0;
	if (sample.direction > 0) return Math.max(0, entry.net);
	const spent = sample.isSavings ? entry.net + entry.transferNet : entry.net;
	return Math.max(0, -spent);
}

function takenBy(matched: StatusTransaction[], categoryId: string) {
	return matched
		.filter((tx) => tx.categoryId === categoryId)
		.reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
}

/** Splits `total` by each line's planned share; the last line takes the rounding. */
function split(total: number, lines: StatusLine[]) {
	const planned = lines.reduce((sum, line) => sum + line.planned, 0);
	let left = total;
	return lines.map((line, index) => {
		if (index === lines.length - 1) return left;
		const share = planned > 0 ? Math.round((total * line.planned) / planned) : 0;
		left -= share;
		return share;
	});
}
