export type InstallmentPlanInput = {
	count: number;
	/** YYYY-MM of the Statement close that bills installment 1. */
	firstMonth: string;
	/** Native cents per installment; defaults to the purchase ÷ count. */
	installmentAmount?: number;
};

export type InstallmentPlanDto = {
	transactionId: string;
	bankAccountId: string;
	name: string;
	count: number;
	firstMonth: string;
	lastMonth: string;
	/** Native cents per installment (the last one may differ by rounding). */
	installmentAmount: number;
	total: number;
	/** Installment the current month's Statement bills, 1 to count. */
	number: number;
	/** Native cents not yet billed after this month's Statement. */
	left: number;
	isoCurrencyCode: string;
};
