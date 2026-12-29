import type { BankMark } from "./incoming-transaction";

const PAIR_WINDOW_DAYS = 3;
const DAY_MS = 86_400_000;

export type TransferCandidate = {
	id: string;
	bankAccountId: string | null;
	amount: number;
	isoCurrencyCode: string;
	date: string;
	categoryId: string;
	/** Null on a Plaid row, which Plaid itself called a transfer or loan payment. */
	bankMark: BankMark | null;
	isTagged: boolean;
};

export type TransferPair = { out: TransferCandidate; into: TransferCandidate };

/**
 * Pairs opposite-sign, equal-size, same-currency moves on different accounts within three days,
 * closest dates first. Moves already tagged go first and prefer each other, so a pair made by an
 * earlier sync stays together.
 */
export function pairTransfers(candidates: TransferCandidate[]): TransferPair[] {
	const outflows = candidates
		.filter((row) => row.amount < 0)
		.sort((a, b) => Number(b.isTagged) - Number(a.isTagged) || a.date.localeCompare(b.date));
	const inflows = candidates.filter((row) => row.amount > 0);
	const used = new Set<string>();
	const pairs: TransferPair[] = [];
	for (const out of outflows) {
		const into = closest(
			out,
			inflows.filter((row) => !used.has(row.id) && canPair(out, row)),
		);
		if (!into) continue;
		used.add(into.id);
		pairs.push({ out, into });
	}
	return pairs;
}

function canPair(out: TransferCandidate, into: TransferCandidate) {
	// A bill can only have paid a card; the same amount arriving by Pix is something else.
	const isBill = out.bankMark === "boleto" || out.bankMark === "card_payment";
	return (
		into.bankAccountId !== out.bankAccountId &&
		into.isoCurrencyCode === out.isoCurrencyCode &&
		into.amount === -out.amount &&
		dayGap(into.date, out.date) <= PAIR_WINDOW_DAYS &&
		(!isBill || into.bankMark === "card_payment")
	);
}

function closest(out: TransferCandidate, inflows: TransferCandidate[]) {
	const isNewPartner = (row: TransferCandidate) => out.isTagged && !row.isTagged;
	const [best] = [...inflows].sort(
		(a, b) =>
			Number(isNewPartner(a)) - Number(isNewPartner(b)) ||
			dayGap(a.date, out.date) - dayGap(b.date, out.date),
	);
	return best ?? null;
}

export function dayGap(a: string, b: string) {
	return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS;
}
