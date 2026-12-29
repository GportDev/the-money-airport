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
	const missing = new Map(
		input.stored
			.filter((row) => !returnedIds.has(row.pluggyTransactionId))
			.map((row) => [row.pluggyTransactionId, row]),
	);
	const incoming = input.incoming.map((row): IncomingTransaction => {
		if (storedIds.has(row.providerId)) return { ...row, replacesId: null };
		const same = sameTransaction(row, [...missing.values()]);
		if (same) missing.delete(same.pluggyTransactionId);
		return { ...row, replacesId: same?.pluggyTransactionId ?? null };
	});
	const recentFrom = shiftDays(input.today, -RECENT_DAYS);
	const removedIds = [...missing.values()]
		.filter((row) => row.date >= recentFrom)
		.map((row) => row.pluggyTransactionId);
	return { incoming, removedIds };
}

function sameTransaction(row: Incoming, missing: StoredTransaction[]) {
	const [closest] = missing
		.filter(
			(old) => old.amount === row.amount && dayGap(old.date, row.date) <= SAME_TRANSACTION_DAYS,
		)
		.sort(
			(a, b) =>
				Number(a.name !== row.name) - Number(b.name !== row.name) ||
				dayGap(a.date, row.date) - dayGap(b.date, row.date),
		);
	return closest ?? null;
}
