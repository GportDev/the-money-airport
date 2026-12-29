import { addDays, todayIso } from "../forecast/dates";
import { isAccessLost, isRefusedCredentials } from "./pluggy-error";

const STALE_AFTER_MS = 3 * 86_400_000;
const WARN_BEFORE_DAYS = 30;

/**
 * What stops a bank from updating: its authorization ended, Pluggy refuses the User's
 * credentials, or the bank could not be read (which clears on its own).
 */
export type ConnectionProblem = "access_lost" | "refused_credentials" | "not_read";

type Connection = {
	status: string;
	errorCode: string | null;
	bankReadAt: Date | null;
	accessEndsOn: string | null;
};

export function connectionHealth(connection: Connection) {
	if (connection.status === "disconnected") return { problem: null, accessEndsOn: null };
	const problem = problemOf(connection);
	return { problem, accessEndsOn: problem === "access_lost" ? null : endingSoon(connection) };
}

function problemOf({ errorCode, bankReadAt, accessEndsOn }: Connection): ConnectionProblem | null {
	if (errorCode && isRefusedCredentials(errorCode)) return "refused_credentials";
	const hasEnded = accessEndsOn !== null && accessEndsOn < todayIso();
	if (hasEnded || (errorCode && isAccessLost(errorCode))) return "access_lost";
	const isStale = bankReadAt !== null && Date.now() - bankReadAt.getTime() >= STALE_AFTER_MS;
	return errorCode || isStale ? "not_read" : null;
}

/** The end date from 30 days before it, else null. */
function endingSoon({ accessEndsOn }: Connection) {
	const isSoon = accessEndsOn !== null && accessEndsOn <= addDays(todayIso(), WARN_BEFORE_DAYS);
	return isSoon ? accessEndsOn : null;
}
