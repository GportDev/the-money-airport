/** One line of Amazon's payments page. `amount` keeps Amazon's sign: a charge is negative. */
export type AmazonPayment = {
	amount: number;
	date: string;
	cardLast4: string | null;
	isStoreCredit: boolean;
	orderNumbers: string[];
};

export type AmazonPayments = {
	customerId: string;
	/** Settled payments only, newest first. */
	payments: AmazonPayment[];
};

export type AmazonListedOrder = {
	orderNumber: string;
	orderedOn: string;
	/** Null for receipts that do not list their items, such as Whole Foods. */
	detailPath: string | null;
};

export type AmazonOrderList = {
	orders: AmazonListedOrder[];
	nextPath: string | null;
};
