import { categoryNameForPlaid } from "../categories/category-defaults";
import type { IncomingTransaction } from "../transactions/incoming-transaction";
import type { PlaidTransactionSnapshot } from "./plaid.port";

/** A Plaid Transaction on one of the User's BankAccounts, ready to ingest. */
export function plaidIncoming(
	tx: PlaidTransactionSnapshot,
	account: { id: string; isoCurrencyCode: string },
): IncomingTransaction {
	return {
		providerId: tx.plaidTransactionId,
		replacesId: tx.pendingTransactionId,
		bankAccountId: account.id,
		name: tx.name,
		merchantName: tx.merchantName,
		merchantLogoUrl: tx.logoUrl,
		amount: tx.amount,
		isoCurrencyCode: tx.isoCurrencyCode ?? account.isoCurrencyCode,
		date: tx.date,
		pending: tx.pending,
		categoryName: categoryNameForPlaid(tx.pfcPrimary, tx.pfcDetailed),
		isTransfer: false,
		columns: {
			pendingTransactionId: tx.pendingTransactionId,
			plaidCategory: tx.legacyCategory,
			plaidPfcPrimary: tx.pfcPrimary,
			plaidPfcDetailed: tx.pfcDetailed,
		},
	};
}
