import { isInCashPlan } from "../accounts/accounts.types";
import type { bankAccount } from "../db/schema/bank-account";
import type { UserSettingsDto } from "../settings/settings.service";

type Account = typeof bankAccount.$inferSelect;

/** Pass as the ledger to scope a run to the User's first Operating cash currency (Base first). */
export const FIRST_LEDGER = "*";

/**
 * One Operating cash currency's plan: only accounts in that currency, in their own Money, and
 * only plan items paid from them. Without a ledger currency the plan converts everything to Base.
 */
export type LedgerScope = {
	/** The currency the run's Money is in. */
	currency: string;
	isLedger: boolean;
	includesAccount: (account: Account) => boolean;
	/** Whether a plan item paid from this BankAccount (null = Operating cash) belongs here. */
	includesPayFrom: (bankAccountId: string | null) => boolean;
	safetyBuffer: number;
	/** Currencies of the User's Operating cash, Base first. */
	operatingCurrencies: string[];
};

export function ledgerScope(
	accounts: Account[],
	settings: UserSettingsDto,
	ledger: string | undefined,
): LedgerScope {
	const base = settings.currency;
	const currencyById = new Map(accounts.map((account) => [account.id, account.isoCurrencyCode]));
	const currencies = operatingCurrencies(accounts, base);
	const chosen = ledger === FIRST_LEDGER ? currencies[0] : ledger;
	return scopeFor(chosen, base, currencyById, settings, currencies);
}

function scopeFor(
	ledger: string | undefined,
	base: string,
	currencyById: Map<string, string>,
	settings: UserSettingsDto,
	currencies: string[],
): LedgerScope {
	const currency = ledger ?? base;
	return {
		currency,
		isLedger: ledger !== undefined,
		includesAccount: (account) => !ledger || account.isoCurrencyCode === ledger,
		includesPayFrom: (bankAccountId) =>
			!ledger || (bankAccountId ? currencyById.get(bankAccountId) : currencies[0]) === ledger,
		safetyBuffer:
			currency === base ? settings.safetyBuffer : (settings.safetyBuffers[currency] ?? 0),
		operatingCurrencies: currencies,
	};
}

function operatingCurrencies(accounts: Account[], base: string) {
	const found = new Set(
		accounts
			.filter((account) => !account.isHidden && isInCashPlan(account))
			.map((account) => account.isoCurrencyCode),
	);
	const others = [...found].filter((code) => code !== base).sort();
	return found.has(base) || others.length === 0 ? [base, ...others] : others;
}
