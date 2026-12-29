import type { BankMark } from "../transactions/incoming-transaction";
import type { PluggyTransaction } from "./pluggy-answers";

const CARD_PAYMENT_CATEGORY = "0510";
const TRANSFER_CATEGORIES = ["04", "05"];
const TRANSFER_OPERATIONS = new Set([
	"PIX",
	"TED",
	"DOC",
	"TEV",
	"TRANSFERENCIA_MESMA_INSTITUICAO",
]);
const BY_OPERATION: Record<string, BankMark> = {
	BOLETO: "boleto",
	RENDIMENTO_APLIC_FINANCEIRA: "interest",
};

/** What the bank says a movement is, or null when that changes nothing. */
export function bankMarkOf(tx: PluggyTransaction, isCard: boolean): BankMark | null {
	if (isCard) return isPaymentReceived(tx) ? "card_payment" : null;
	if (isBillPaid(tx)) return "card_payment";
	const operation = tx.operationType ?? "";
	const isTransfer =
		TRANSFER_OPERATIONS.has(operation) || TRANSFER_CATEGORIES.some((id) => isUnder(tx, id));
	return BY_OPERATION[operation] ?? (isTransfer ? "transfer" : null);
}

function isPaymentReceived(tx: PluggyTransaction) {
	const isPayment = tx.operationType === "PAGAMENTO_FATURA" || isUnder(tx, CARD_PAYMENT_CATEGORY);
	return tx.type === "CREDIT" && isPayment;
}

/** Nubank files a bill payment as OUTROS and names it only in the text. */
function isBillPaid(tx: PluggyTransaction) {
	const text = `${tx.operationTypeAdditionalInfo ?? ""} ${tx.description}`;
	const isNamedBill = tx.operationType === "OUTROS" && /fatura/i.test(text);
	return tx.type === "DEBIT" && (isUnder(tx, CARD_PAYMENT_CATEGORY) || isNamedBill);
}

function isUnder(tx: PluggyTransaction, categoryId: string) {
	return tx.categoryId?.startsWith(categoryId) ?? false;
}
