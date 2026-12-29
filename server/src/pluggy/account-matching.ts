import type { PluggyAccountSnapshot } from "./pluggy.types";

export type StoredAccount = {
	id: string;
	name: string;
	type: string;
	mask: string | null;
	isoCurrencyCode: string;
	pluggyAccountId: string | null;
};
/** An account the app can't match alone, with the new ones it could be. */
export type AccountQuestion = { account: StoredAccount; candidates: PluggyAccountSnapshot[] };

/**
 * Finds each stored account in a connection that gives every account a new id: by id when it kept
 * it, else by type, currency, and last 4 digits when that names exactly one on both sides.
 */
export function matchAccounts(stored: StoredAccount[], found: PluggyAccountSnapshot[]) {
	const matches = new Map<string, string>();
	const taken = new Set<string>();
	const take = (account: StoredAccount, snapshot: PluggyAccountSnapshot) => {
		matches.set(account.id, snapshot.pluggyAccountId);
		taken.add(snapshot.pluggyAccountId);
	};
	for (const account of stored) {
		const same = found.find((row) => row.pluggyAccountId === account.pluggyAccountId);
		if (same) take(account, same);
	}
	const isKnownBank =
		matches.size > 0 || stored.some((account) => found.some((row) => isAlike(account, row)));
	const left = stored.filter((account) => !matches.has(account.id));
	const free = found.filter((row) => !taken.has(row.pluggyAccountId));
	for (const account of left) {
		const alike = free.filter((row) => isAlike(account, row));
		const [only] = alike;
		const isCertain =
			alike.length === 1 && only && left.filter((other) => isAlike(other, only)).length === 1;
		if (isCertain) take(account, only);
	}
	const questions = left
		.filter((account) => !matches.has(account.id))
		.map((account) => ({
			account,
			candidates: free.filter((row) => !taken.has(row.pluggyAccountId) && isSameKind(account, row)),
		}))
		.filter((question) => question.candidates.length > 0);
	return { matches, questions, isKnownBank };
}

function isSameKind(account: StoredAccount, row: PluggyAccountSnapshot) {
	return account.type === row.type && account.isoCurrencyCode === row.isoCurrencyCode;
}

function isAlike(account: StoredAccount, row: PluggyAccountSnapshot) {
	return account.mask !== null && account.mask === row.mask && isSameKind(account, row);
}
