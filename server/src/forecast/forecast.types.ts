import type { BankAccountDto } from "../accounts/accounts.types";
import type { DebtStrategy } from "../debt/debt-order";
import type { Installments, InstallmentsDto } from "./installments";
import type { PlanGroup } from "./line-status.query";
import type { PlanItemKind, SectionType } from "./projection";
import type { RemittanceEstimate } from "./remittance";

export type OneOffStatus = "expected" | "done" | "cancelled";

export type OneOffDto = {
	id: string;
	sectionId: string;
	name: string;
	date: string;
	/** Base cents, signed: + inflow, − outflow. */
	amount: number;
	bankAccountId: string | null;
	categoryId: string | null;
	goalId: string | null;
	status: OneOffStatus;
	matchedTransactionId: string | null;
};

export type ForecastSectionDto = {
	id: string;
	name: string;
	type: SectionType;
	sortOrder: number;
};

export type ForecastRowDto = {
	id: string;
	sectionId: string;
	name: string;
	dayOfMonth: number | null;
	categoryId: string | null;
	recurringItemId: string | null;
	bankAccountId: string | null;
	goalId: string | null;
	sortOrder: number;
	installments: InstallmentsDto | null;
};

export type ForecastRowFull = ForecastRowDto & {
	/** F12.25: the Debt plan already models these payments, so totals leave the row out. */
	countedInDebt: boolean;
	typicalMonthly: number;
	/** What the row plans in its own currency when that has no rate into Base. */
	unconverted: { currency: string; typicalMonthly: number } | null;
	/** Twelve Plan amounts, January first. */
	sparkline: number[];
	/** Month (1-12) → Plan and, for past months with a RecurringItem or Category, the Actual. */
	cells: Record<number, { plan: number; actual: number | null }>;
};

export type ForecastSectionFull = ForecastSectionDto & {
	/** The Budget group the Year tab files these lines under (CAP-101). */
	key: PlanGroup;
	rows: ForecastRowFull[];
	oneOffs: OneOffDto[];
	/** Month (1-12) → sum of Plan amounts. */
	totals: Record<number, number>;
};

export type ForecastSummary = {
	baseCurrency: string;
	safetyBuffer: number;
	cashFlow: Record<number, number>;
	/** Month-end; past months from snapshots, the rest projected. */
	operatingCash: Record<number, number>;
	lowPoint: Record<number, { date: string; value: number }>;
	shortfalls: { date: string; short: number }[];
	creditCardTotal: Record<number, number>;
	savingsTotal: Record<number, number>;
	fixedExpensesTotal: Record<number, number>;
	variableExpensesTotal: Record<number, number>;
	debtPaymentsTotal: Record<number, number>;
	paybackTotal: Record<number, number>;
	debtTotal: Record<number, number>;
	projectedBalanceSeries: { month: number; value: number; projected: boolean }[];
	/** Currencies with no rate into Base; their accounts, lines, and Actuals are left out. */
	omittedCurrencies: string[];
};

export type ForecastMonthItem = {
	kind: PlanItemKind;
	name: string;
	amount: number;
	/** forecast_row, One-off, or BankAccount id (card and loan payments). */
	sourceId: string | null;
	/** Payback only: what each liability took. */
	split?: { bankAccountId: string; name: string; amount: number }[];
	/** Card payments paid ahead: the Statement's due date. */
	dueDate?: string;
	/** A plan line past its day and unpaid, moved to tomorrow. */
	isLate?: boolean;
};

export type ForecastMonthLine =
	| {
			source: "transaction";
			transactionId: string;
			name: string;
			amount: number;
			bankAccountId: string;
			isPending: boolean;
			categoryId: string;
			balanceAfter: number;
	  }
	| (ForecastMonthItem & { source: "plan"; balanceAfter: number });

export type ForecastMonthDay = {
	date: string;
	in: number;
	out: number;
	net: number;
	balanceAfter: number;
	/** After today: plan lines only. Through today: Transactions only. */
	isProjected: boolean;
	lines: ForecastMonthLine[];
};

export type ForecastMonth = {
	baseCurrency: string;
	/** The ledger's Money: every amount in this month is in it. */
	currency: string;
	/** Currencies with Operating cash; more than one shows a currency switch. */
	operatingCurrencies: string[];
	safetyBuffer: number;
	openingBalance: number;
	closingBalance: number;
	series: { date: string; value: number; projected: boolean }[];
	lowPoint: { date: string; value: number };
	shortfalls: { date: string; short: number }[];
	totals: { inActual: number; inPlanned: number; outActual: number; outPlanned: number };
	days: ForecastMonthDay[];
	cardsMissingDueDate: { bankAccountId: string; name: string }[];
	omittedCurrencies: string[];
	/** Another currency's ledger that drops below its buffer: what to send from Base to cover it. */
	remittance: RemittanceEstimate | null;
};

export type RowInput = {
	sectionId: string;
	name: string;
	dayOfMonth?: number | null;
	categoryId?: string | null;
	recurringItemId?: string | null;
	bankAccountId?: string | null;
	goalId?: string | null;
	installments?: Installments | null;
};

export type RowPatch = Partial<Omit<RowInput, "sectionId">> & {
	sortOrder?: number;
};

export type OneOffInput = {
	sectionId: string;
	name: string;
	date: string;
	amount: number;
	bankAccountId?: string | null;
	categoryId?: string | null;
	goalId?: string | null;
};

export type OneOffPatch = Partial<Omit<OneOffInput, "sectionId">> & {
	status?: OneOffStatus;
};

export type DebtLiability = {
	account: BankAccountDto;
	/** Balance ÷ total debt. */
	share: number;
	/** This month, Base cents. */
	scheduledPayment: number;
	payback: number;
	/** Next period, Base cents. */
	projectedInterest: number;
	/** `YYYY-MM`, null when not paid off within the range. */
	payoffMonth: string | null;
};

export type DebtPlan = {
	baseCurrency: string;
	strategy: DebtStrategy;
	safetyBuffer: number;
	paybackDay: number | null;
	totalDebt: number;
	debtFreeMonth: string | null;
	projectedInterest12m: number;
	utilization: number | null;
	liabilities: DebtLiability[];
	notInPlan: { account: BankAccountDto }[];
	series: { month: string; balances: Record<string, number>; payback: number }[];
};

/** The read-only Debt section of the Year plan: computed per liability, never stored. */
export type ForecastDebtSection = {
	type: "debt";
	rows: {
		bankAccountId: string;
		name: string;
		kind: "card_payment" | "loan_payment";
		cells: Record<number, { scheduled: number; payback: number; actual: number | null }>;
	}[];
	totals: Record<number, number>;
};
