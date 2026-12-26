import type { BetterCard } from "../card-benefits/card-benefits.types";
import type { PersonFilter } from "../household/person-filter";

export const TRANSFER_TAGS = ["transfer", "savings_transfer"] as const;
export type TransferTag = (typeof TRANSFER_TAGS)[number];

type TransactionCategory = { id: string; name: string; icon: string; color: string };

type TransactionPerson = { id: string; name: string };

export type TransactionListItem = {
	id: string;
	date: string;
	name: string;
	merchantName: string | null;
	merchantLogoUrl: string | null;
	amount: number;
	isoCurrencyCode: string;
	pending: boolean;
	isManual: boolean;
	tags: string[];
	/** True for every part of a split Transaction. */
	isSplit: boolean;
	category: TransactionCategory | null;
	/** The group its Money counts under instead of its Category. */
	group: TransactionCategory | null;
	/** Who it is marked to; null when it is Shared. */
	person: TransactionPerson | null;
	account: {
		id: string;
		name: string;
		mask: string | null;
		institutionLogo: string | null;
	} | null;
	/** The User's other card that would have earned more; null when this one was the best. */
	betterCard: BetterCard | null;
	/** True when this Transaction is linked as a refund of an expense. */
	isRefund: boolean;
	/** True once a Statement import matched or added it. */
	isStatementConfirmed: boolean;
	/** True when a Statement import found no line for this hand-entered row. */
	isNotOnStatement: boolean;
	/** A card purchase the bank bills in installments; `number` is this month's Statement's. */
	installment: {
		number: number;
		count: number;
		installmentAmount: number;
		firstMonth: string;
		lastMonth: string;
	} | null;
};

export type TransactionDetail = TransactionListItem & {
	notes: string | null;
	plaidPfcPrimary: string | null;
	/** The Fund this Transaction was assigned to. */
	fundEntry: { id: string; goalId: string; goalName: string } | null;
	similar: TransactionListItem[];
	split: TransactionSplit | null;
	/** The other side of a transfer between currencies; the rate is received per unit sent. */
	linkedTransfer: {
		id: string;
		amount: number;
		isoCurrencyCode: string;
		effectiveRate: number;
	} | null;
	/** The expense this refund pays back, and the refunds that pay this expense back. */
	refund: { of: TransactionListItem | null; refundedBy: TransactionListItem[] };
};

export type MerchantDto = { name: string; logoUrl: string | null };

export type TransactionRuleDto = {
	id: string;
	merchant: string;
	/** Native cents; null matches any amount. */
	amount: number | null;
	category: TransactionCategory;
};

/** A missing `personId` keeps the original's person; null is Shared. */
export type SplitPartInput = { categoryId: string; amount: number; personId?: string | null };

/** The parts of a split Transaction, parent part first. `total` is the original amount. */
export type TransactionSplit = {
	parentId: string;
	total: number;
	parts: {
		id: string;
		amount: number;
		category: TransactionCategory | null;
		person: TransactionPerson | null;
	}[];
};

export type TransactionFilters = {
	cursor?: string;
	limit: number;
	dateFrom?: string;
	dateTo?: string;
	accountIds: string[];
	/** Matches a Transaction's own Category or its group. */
	categoryIds: string[];
	/** Matches what the Budget and Reports count it under: its group, else its Category. */
	countedInIds?: string[];
	isGrouped?: boolean;
	search?: string;
	pending?: boolean;
	amountMin?: number;
	amountMax?: number;
	/** One person's Transactions, or the Shared ones. */
	person?: PersonFilter;
	sortDir: "asc" | "desc";
};
