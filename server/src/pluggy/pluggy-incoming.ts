import type { IncomingTransaction } from "../transactions/incoming-transaction";
import { toCents } from "./pluggy-account-snapshot";
import type { PluggyTransaction } from "./pluggy-answers";
import { bankMarkOf } from "./pluggy-bank-mark";
import { categoryNameForPluggy } from "./pluggy-categories";
import { brasiliaDate } from "./pluggy-dates";
import { cleanDescription } from "./pluggy-description";

const TRANSFER_CATEGORY = "Transfer";

type Account = { id: string; isoCurrencyCode: string; isCard: boolean };
/** `isEstimate` marks a foreign purchase the bank has not charged in the account's currency yet. */
export type NativeAmount = { cents: number; isEstimate: boolean };

/** A Pluggy Transaction on one of the User's BankAccounts, ready to ingest. */
export function pluggyIncoming(
	tx: PluggyTransaction,
	account: Account,
	native: NativeAmount,
): Omit<IncomingTransaction, "replacesId"> {
	const bankMark = bankMarkOf(tx, account.isCard);
	const isPaymentReceived = account.isCard && bankMark === "card_payment";
	const parcela = parcelaOf(tx);
	return {
		providerId: tx.id,
		bankAccountId: account.id,
		name: cleanDescription(tx.description, parcela.parcelaNumber !== null),
		merchantName: tx.merchant?.name?.trim() || null,
		merchantLogoUrl: null,
		amount: tx.type === "DEBIT" ? -native.cents : native.cents,
		isoCurrencyCode: account.isoCurrencyCode,
		date: brasiliaDate(tx.date),
		pending: tx.status === "PENDING" || native.isEstimate,
		categoryName: categoryNameOf(tx, isPaymentReceived, bankMark === "card_payment"),
		isTransfer: isPaymentReceived,
		columns: { bankMark, ...parcela },
	};
}

/** The bank's own amount in the account's currency, unsigned; null while it has not sent one. */
export function chargedCents(tx: PluggyTransaction, accountCurrency: string) {
	const currency = tx.currencyCode?.toUpperCase() ?? accountCurrency;
	const amount = currency === accountCurrency ? tx.amount : tx.amountInAccountCurrency;
	return amount == null ? null : Math.abs(toCents(amount));
}

function categoryNameOf(tx: PluggyTransaction, isPaymentReceived: boolean, isBill: boolean) {
	if (isPaymentReceived) return TRANSFER_CATEGORY;
	return isBill ? "Debt Payment" : categoryNameForPluggy(tx.categoryId);
}

function parcelaOf({ creditCardMetadata: card }: PluggyTransaction) {
	if (!card?.installmentNumber || !card.totalInstallments || card.totalInstallments < 2) {
		return { parcelaNumber: null, parcelaCount: null, parcelaPurchasedOn: null };
	}
	return {
		parcelaNumber: card.installmentNumber,
		parcelaCount: card.totalInstallments,
		parcelaPurchasedOn: card.purchaseDate ? brasiliaDate(card.purchaseDate) : null,
	};
}
