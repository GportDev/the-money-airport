import type { BaseValue } from "../fx/base-value";
import type { CardSummary, LoanTermsDto } from "../liabilities/liabilities.types";
import type { ConnectionProblem } from "../pluggy/connection-health";

export const DISPLAY_GROUPS = ["cash", "credit", "investment", "loan", "vehicle", "other"] as const;

export type DisplayGroup = (typeof DISPLAY_GROUPS)[number];

export type NetWorthRange = "1m" | "3m" | "1y" | "ytd";

export function isAssetType(type: string) {
	return type !== "credit" && type !== "loan";
}

/** Operating cash: an explicit toggle on cash BankAccounts, else visible checking accounts. */
export function isInCashPlan(account: {
	inCashPlan: boolean | null;
	displayGroup: string;
	type: string;
	isHidden: boolean;
}) {
	if (account.displayGroup !== "cash") {
		return false;
	}
	return account.inCashPlan ?? (account.type === "checking" && !account.isHidden);
}

export type BankAccountDto = {
	id: string;
	name: string;
	officialName: string | null;
	displayGroup: DisplayGroup;
	type: string;
	mask: string | null;
	currentBalance: number;
	/** The balance in Base at the latest rate; null when it already is in Base. */
	baseValue: BaseValue | null;
	availableBalance: number | null;
	creditLimit: number | null;
	isAsset: boolean;
	institutionName: string | null;
	institutionLogo: string | null;
	lastSyncedAt: string | null;
	source: "plaid" | "pluggy" | "manual";
	isoCurrencyCode: string;
	isHidden: boolean;
	/** Yearly rate in basis points, entered by the User. */
	apyBps: number | null;
	/** Operating cash; only cash BankAccounts can be in it. */
	inCashPlan: boolean;
	/** Liabilities only: whether Payback pays it down. */
	inDebtPlan: boolean;
	/** Order under the custom debt strategy. */
	debtPriority: number | null;
	/** Cards and loans: yearly rate in basis points. */
	aprBps: number | null;
	card: CardSummary | null;
	loan: LoanTermsDto | null;
	/** Funds hosted in this BankAccount; empty unless it is a Fund host. */
	funds: { goalId: string; name: string; balance: number }[];
	/** Host only: balance − sum of its Funds, native. */
	unassigned: number | null;
	plaidItemId: string | null;
	plaidItemStatus: string | null;
	errorCode: string | null;
	/** Set on an account linked through Pluggy. */
	pluggyConnection: {
		id: string;
		status: string;
		/** What stops the bank from updating; null when nothing does. */
		problem: ConnectionProblem | null;
		/** The day the bank's authorization ends, set from 30 days before it. */
		accessEndsOn: string | null;
	} | null;
	sparkline: { date: string; value: number }[];
};

export type GroupSummary = {
	group: DisplayGroup;
	total: number;
	change: number;
};

export type NetWorthResponse = {
	current: number;
	change: number;
	changePercent: number;
	baseCurrency: string;
	series: { date: string; value: number }[];
	assets: { group: string; total: number }[];
	liabilities: { group: string; total: number }[];
	groups: GroupSummary[];
	/** Only when something was left out: currencies with no rate into Base. */
	omittedCurrencies?: string[];
};
