import { addDays } from "./dates";

/** When only the due day is known, the Statement is assumed to close this many days before. */
const GRACE_PERIOD_DAYS = 25;

type CardDays = {
	closeDay?: number | null;
	dueDay?: number | null;
	latestStatement?: { periodEnd: string; dueDate: string | null } | null;
};

export function dueDayOf({ dueDay, latestStatement }: CardDays) {
	return dueDay ?? (latestStatement?.dueDate ? dayOf(latestStatement.dueDate) : null);
}

/** The day a card's Statements close: known, read from the latest one, or worked back from due. */
export function closeDayOf(card: CardDays) {
	const dueDay = dueDayOf(card);
	return (
		card.closeDay ??
		(card.latestStatement ? dayOf(card.latestStatement.periodEnd) : null) ??
		(dueDay
			? dayOf(addDays(`2000-01-${String(dueDay).padStart(2, "0")}`, -GRACE_PERIOD_DAYS))
			: null)
	);
}

function dayOf(date: string) {
	return Number(date.slice(8, 10));
}
