import type { BudgetGroup } from "../categories/category-defaults";
import type { PersonFilter } from "../household/person-filter";

export type ReportRange = { dateFrom: string; dateTo: string };

/** A range, read for the whole household or for one person. */
export type ReportScope = ReportRange & { person?: PersonFilter };

type ReportEnvelope = {
	baseCurrency: string;
	/** Currencies with no FX rate into Base currency; their amounts are left out. */
	omittedCurrencies: string[];
};

export type CategoryTotal = {
	categoryId: string;
	categoryName: string;
	color: string;
	icon: string;
	/** Spend net of refunds (or income received), Base cents, always > 0. */
	total: number;
};

export type SpendingReport = ReportEnvelope & { categories: CategoryTotal[] };

export type SpendingByCategoryReport = ReportEnvelope & {
	categories: (CategoryTotal & { group: BudgetGroup })[];
	/** Income Categories, largest first. */
	income: CategoryTotal[];
};

export type IncomeVsExpensesReport = ReportEnvelope & {
	months: { month: string; income: number; expenses: number }[];
};

export type CashFlowTrendReport = ReportEnvelope & {
	months: { month: string; net: number }[];
};

export type BalanceHistoryReport = ReportEnvelope & {
	accounts: { accountId: string; name: string; isAsset: boolean }[];
	/** End-of-day balance in Base cents; liabilities read as the amount owed. */
	points: { date: string; accountId: string; balance: number }[];
};
