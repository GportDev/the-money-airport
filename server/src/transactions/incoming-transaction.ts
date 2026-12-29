import type { transaction } from "../db/schema/transaction";

/** The column that holds a provider's own id, unique for each User. */
export type ProviderIdColumn = "plaidTransactionId" | "pluggyTransactionId";

type ProviderColumns = Pick<
	typeof transaction.$inferInsert,
	| "pendingTransactionId"
	| "plaidCategory"
	| "plaidPfcPrimary"
	| "plaidPfcDetailed"
	| "bankMark"
	| "parcelaNumber"
	| "parcelaCount"
	| "parcelaPurchasedOn"
>;

/** One Transaction as a bank provider reports it, in our signs and cents. */
export type IncomingTransaction = {
	providerId: string;
	/** The id of the stored row it takes over: its pending row, or the same one under an old id. */
	replacesId: string | null;
	bankAccountId: string;
	name: string;
	merchantName: string | null;
	merchantLogoUrl: string | null;
	amount: number;
	isoCurrencyCode: string;
	date: string;
	pending: boolean;
	/** The seeded Category the provider's own maps to; a Rule still wins. */
	categoryName: string | null;
	/** True when it is a Transfer whatever its Category, like a payment a card received. */
	isTransfer: boolean;
	columns: ProviderColumns;
};

export type ProviderChanges = {
	idColumn: ProviderIdColumn;
	incoming: IncomingTransaction[];
	removedIds: string[];
};

/** What the bank says a movement is, when that decides how the app treats it. */
export const BANK_MARKS = ["transfer", "boleto", "card_payment", "interest", "investment"] as const;
export type BankMark = (typeof BANK_MARKS)[number];
