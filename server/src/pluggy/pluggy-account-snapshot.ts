import type { PluggyAccountSnapshot, PluggyAccountType, UnavailableAccount } from "./pluggy.types";
import type { PluggyAccount } from "./pluggy-answers";

const ACCOUNT_TYPES: Record<string, PluggyAccountType> = {
	CHECKING_ACCOUNT: "checking",
	SAVINGS_ACCOUNT: "savings",
	CREDIT_CARD: "credit",
};
const MASK_LENGTH = 4;

/** Splits Pluggy's accounts into the ones the app can add and the ones it can't, with why. */
export function readAccounts(accounts: PluggyAccount[]) {
	const available: PluggyAccountSnapshot[] = [];
	const unavailable: UnavailableAccount[] = [];
	for (const account of accounts) {
		const type = ACCOUNT_TYPES[account.subtype];
		const name = nameOf(account);
		if (!type) {
			unavailable.push({ name, reason: "This type of account is not supported yet." });
		} else if (!account.currencyCode) {
			unavailable.push({ name, reason: "Pluggy did not say which currency it is in." });
		} else {
			available.push(snapshotOf(account, type, name, account.currencyCode));
		}
	}
	return { available, unavailable };
}

function snapshotOf(
	account: PluggyAccount,
	type: PluggyAccountType,
	name: string,
	currency: string,
): PluggyAccountSnapshot {
	const isCard = type === "credit";
	return {
		pluggyAccountId: account.id,
		name,
		type,
		mask: maskOf(account.number),
		currentBalance: toCents(account.balance),
		availableBalance: isCard ? centsOrNull(account.creditData?.availableCreditLimit) : null,
		creditLimit: isCard ? centsOrNull(account.creditData?.creditLimit) : null,
		isoCurrencyCode: currency.toUpperCase(),
	};
}

function nameOf(account: PluggyAccount) {
	return account.marketingName?.trim() || account.name.trim() || "Account";
}

function maskOf(number: string | null | undefined) {
	const digits = (number ?? "").replace(/\D/g, "");
	return digits.length >= MASK_LENGTH ? digits.slice(-MASK_LENGTH) : null;
}

export function toCents(amount: number) {
	return Math.round(amount * 100);
}

function centsOrNull(amount: number | null | undefined) {
	return amount == null ? null : toCents(amount);
}
