import { formatShortDate } from "@/lib/format";
import type { BankAccount } from "@/types";

export type BankFix = "update" | "credentials";
export type BankNotice = { text: string; fix: BankFix | null; isProblem: boolean };

const HOUR_MS = 3_600_000;

/** What an account's bank connection needs, and what the User can do about it. */
export function bankNotice(account: BankAccount): BankNotice | null {
	const { pluggyConnection: connection, lastSyncedAt } = account;
	const bank = account.institutionName ?? "this bank";
	if (connection?.problem === "access_lost") {
		return { text: `Pluggy lost access to ${bank}.`, fix: "update", isProblem: true };
	}
	if (connection?.problem === "refused_credentials") {
		return { text: "Your Pluggy secret no longer works.", fix: "credentials", isProblem: true };
	}
	if (connection?.problem === "not_read") {
		return { text: lastReadText(bank, lastSyncedAt), fix: null, isProblem: true };
	}
	if (connection?.accessEndsOn) {
		const day = formatShortDate(connection.accessEndsOn);
		const text = `Access ends ${day}. Renew it in Pluggy Passport.`;
		return { text, fix: "update", isProblem: false };
	}
	return null;
}

function lastReadText(bank: string, readAt: string | null) {
	if (!readAt) return `Pluggy has not read ${bank} yet.`;
	const hours = Math.floor((Date.now() - new Date(readAt).getTime()) / HOUR_MS);
	if (hours < 1) return `${bank} was last read less than an hour ago.`;
	const [count, unit] = hours < 24 ? [hours, "hour"] : [Math.floor(hours / 24), "day"];
	return `${bank} was last read ${count} ${unit}${count === 1 ? "" : "s"} ago.`;
}
