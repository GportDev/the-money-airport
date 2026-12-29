import { addDays, todayIso } from "../forecast/dates";
import type { PluggyItem } from "./pluggy-answers";
import { brasiliaDate } from "./pluggy-dates";
import { isAccessLost } from "./pluggy-error";

/** Pluggy writes the year 9999 when an authorization has no known end. */
const LONGEST_ACCESS_DAYS = 5 * 365;

/** Why Pluggy can no longer read the bank, or null while it can. */
export function accessErrorOf(item: PluggyItem) {
	const code = item.error?.code ?? item.status;
	return isAccessLost(code) ? code : null;
}

/** What one read says about the connection itself. */
export function itemState(item: PluggyItem) {
	return {
		errorCode: accessErrorOf(item) ?? item.error?.code ?? null,
		bankReadAt: item.lastUpdatedAt ? new Date(item.lastUpdatedAt) : null,
		accessEndsOn: accessEnd(item.consentExpiresAt),
	};
}

function accessEnd(consentExpiresAt: string | null | undefined) {
	if (!consentExpiresAt) return null;
	const endsOn = brasiliaDate(consentExpiresAt);
	return endsOn > addDays(todayIso(), LONGEST_ACCESS_DAYS) ? null : endsOn;
}
