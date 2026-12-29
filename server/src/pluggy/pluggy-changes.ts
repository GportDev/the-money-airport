import { shiftDays } from "../reports/report-dates";
import type { IncomingTransaction } from "../transactions/incoming-transaction";
import { dayGap } from "../transactions/transfer-pairs";

const SAME_TRANSACTION_DAYS = 3;
const RECENT_DAYS = 60;

export type StoredTransaction = {
	pluggyTransactionId: string;
	/** The whole amount, with the parts of a split added back. */
	amount: number;
	date: string;
	name: string;
};
type Incoming = Omit<IncomingTransaction, "replacesId">;

/** From which day to read again: far enough back to see a recent row come back with a new id. */
export function readFrom(stored: StoredTransaction[], today: string) {
	if (stored.length === 0) return null;
	const newest = stored.reduce((latest, row) => (row.date > latest ? row.date : latest), "");
	const usual = shiftDays(today, -RECENT_DAYS);
	return shiftDays(newest < usual ? newest : usual, -SAME_TRANSACTION_DAYS);
}

/**
 * Compares one complete read with what is stored. A stored row the bank stopped returning is the
 * same Transaction as a new one of its size within three days; the other recent ones are gone.
 */
export function changesOf(input: {
	incoming: Incoming[];
	/** Ids in the read that are not saved yet, such as a parcela dated in the future. */
	skippedIds: string[];
	stored: StoredTransaction[];
	today: string;
}) {
	const storedIds = new Set(input.stored.map((row) => row.pluggyTransactionId));
	const returnedIds = new Set([
		...input.incoming.map((row) => row.providerId),
		...input.skippedIds,
	]);
	const missing = input.stored.filter((row) => !returnedIds.has(row.pluggyTransactionId));
	const unknown = input.incoming.filter((row) => !storedIds.has(row.providerId));
	const replaced = sameTransactions(unknown, missing);
	const replacedIds = new Set(replaced.values());
	const recentFrom = shiftDays(input.today, -RECENT_DAYS);
	return {
		incoming: input.incoming.map(
			(row): IncomingTransaction => ({ ...row, replacesId: replaced.get(row.providerId) ?? null }),
		),
		removedIds: missing
			.filter((row) => row.date >= recentFrom && !replacedIds.has(row.pluggyTransactionId))
			.map((row) => row.pluggyTransactionId),
	};
}

/**
 * New id to old id. The closest dates pair first over the whole read, then equal names, so that
 * a renewed connection, where every id is new, never swaps two purchases of the same amount.
 */
function sameTransactions(unknown: Incoming[], missing: StoredTransaction[]) {
	const pairs = unknown.flatMap((row) =>
		missing
			.filter((old) => old.amount === row.amount)
			.map((old) => ({
				newId: row.providerId,
				oldId: old.pluggyTransactionId,
				gap: dayGap(old.date, row.date),
				isRenamed: old.name !== row.name,
			}))
			.filter((pair) => pair.gap <= SAME_TRANSACTION_DAYS),
	);
	pairs.sort((a, b) => a.gap - b.gap || Number(a.isRenamed) - Number(b.isRenamed));
	const replaced = new Map<string, string>();
	const used = new Set<string>();
	for (const { newId, oldId } of pairs) {
		if (replaced.has(newId) || used.has(oldId)) continue;
		replaced.set(newId, oldId);
		used.add(oldId);
	}
	return replaced;
}
