import type { PluggyAccountSnapshot, UnavailableAccount } from "./pluggy.types";
import { toCents } from "./pluggy-account-snapshot";
import type { PluggyAccount, PluggyInvestment } from "./pluggy-answers";

const WITHDRAWN = "TOTAL_WITHDRAWAL";
const HOME_CURRENCY = "BRL";

type Bank = { itemId: string; name: string | null };
/** Money put away at a bank: after taxes, and before them when the bank says so. */
type Holding = { currency: string; net: number; gross: number | null };

/** Pluggy has no account for investments, so the app gives them one per bank and currency. */
export function investmentAccountId(itemId: string, currency: string) {
	return `investments:${itemId}:${currency}`;
}

/**
 * Everything a bank holds in investments and caixinhas, summed by currency. A currency whose
 * money was all withdrawn comes back as zero; one the bank says nothing about does not come back.
 */
export function investmentSnapshots(
	bank: Bank,
	accounts: PluggyAccount[],
	investments: PluggyInvestment[],
): PluggyAccountSnapshot[] {
	const totals = totalsOf(holdingsOf(accounts, investments));
	if (totals.size === 0 && hasNoReserve(accounts)) totals.set(HOME_CURRENCY, 0);
	return [...totals].map(([currency, total]) => ({
		pluggyAccountId: investmentAccountId(bank.itemId, currency),
		name: nameFor(bank.name, currency),
		type: "investment",
		mask: null,
		currentBalance: total,
		availableBalance: null,
		creditLimit: null,
		isoCurrencyCode: currency,
	}));
}

/** Set when the bank says money is set aside and leaves out how much. */
export function unknownReserve(accounts: PluggyAccount[]): UnavailableAccount[] {
	const isUnknown = accounts.some(
		({ bankData }) => bankData?.hasReservedBalance && !bankData.reservedBalances?.length,
	);
	return isUnknown
		? [{ name: "Money set aside", reason: "The bank did not say how much there is." }]
		: [];
}

/** The balance of a checking account without the money its bank also reports as an investment. */
export function balanceWithoutInvested(
	snapshot: PluggyAccountSnapshot,
	account: PluggyAccount | undefined,
	investedAmounts: { currency: string; cents: number }[],
) {
	const invested = toCents(account?.bankData?.automaticallyInvestedBalance ?? 0);
	const isReportedTwice =
		invested > 0 &&
		invested <= snapshot.currentBalance &&
		investedAmounts.some(
			(row) => row.currency === snapshot.isoCurrencyCode && row.cents === invested,
		);
	return isReportedTwice ? snapshot.currentBalance - invested : snapshot.currentBalance;
}

/** Each investment's amounts and their totals, to recognize the same money inside checking. */
export function investedAmounts(accounts: PluggyAccount[], investments: PluggyInvestment[]) {
	const holdings = holdingsOf(accounts, investments);
	const single = holdings.flatMap(({ currency, net, gross }) =>
		[net, gross].flatMap((cents) => (cents === null ? [] : [{ currency, cents }])),
	);
	const totals = [...totalsOf(holdings)].map(([currency, cents]) => ({ currency, cents }));
	return [...single, ...totals];
}

function totalsOf(holdings: Holding[]) {
	const totals = new Map<string, number>();
	for (const { currency, net } of holdings) {
		totals.set(currency, (totals.get(currency) ?? 0) + net);
	}
	return totals;
}

/** A caixinha the bank reports as an investment too, for the same amount, counts once. */
function holdingsOf(accounts: PluggyAccount[], investments: PluggyInvestment[]) {
	const holdings = investments.map(holdingOf);
	const unmatched = [...holdings];
	const reserves = accounts.flatMap(reservesOf).filter((reserve) => {
		const same = unmatched.findIndex(
			(row) => row.currency === reserve.currency && [row.net, row.gross].includes(reserve.net),
		);
		if (same === -1) return true;
		unmatched.splice(same, 1);
		return false;
	});
	return [...holdings, ...reserves];
}

function holdingOf(investment: PluggyInvestment): Holding {
	const currency = investment.currencyCode.toUpperCase();
	if (investment.status === WITHDRAWN) return { currency, net: 0, gross: null };
	return {
		currency,
		net: toCents(investment.balance),
		gross: investment.amount == null ? null : toCents(investment.amount),
	};
}

/** A caixinha has one amount for each rate it earns; together they are one holding. */
function reservesOf({ bankData }: PluggyAccount): Holding[] {
	return (bankData?.reservedBalances ?? []).flatMap((reserve) => {
		const byCurrency = new Map<string, number>();
		for (const { amount, currencyCode } of reserve.availableAmounts) {
			const currency = currencyCode.toUpperCase();
			byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + toCents(amount));
		}
		return [...byCurrency].map(([currency, net]) => ({ currency, net, gross: null }));
	});
}

function hasNoReserve(accounts: PluggyAccount[]) {
	const answers = accounts.flatMap(({ bankData }) => bankData?.hasReservedBalance ?? []);
	return answers.length > 0 && answers.every((hasReserve) => !hasReserve);
}

function nameFor(bankName: string | null, currency: string) {
	const name = bankName ? `${bankName} investments` : "Investments";
	return currency === HOME_CURRENCY ? name : `${name} (${currency})`;
}
