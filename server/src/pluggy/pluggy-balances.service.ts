import { Injectable, Logger } from "@nestjs/common";
import type { PluggyAccountSnapshot, UnavailableAccount } from "./pluggy.types";
import { readAccounts } from "./pluggy-account-snapshot";
import { PluggyAccountsService } from "./pluggy-accounts.service";
import type { PluggyAccount, PluggyInvestment } from "./pluggy-answers";
import type { PluggySession } from "./pluggy-client";
import { pluggyErrorCode } from "./pluggy-error";
import {
	balanceWithoutInvested,
	investedAmounts,
	investmentSnapshots,
	unknownReserve,
} from "./pluggy-investments";

type Connection = { id: string; userId: string; pluggyItemId: string; institutionName: string };
type InvestmentsRead = { rows: PluggyInvestment[]; error: null } | { rows: null; error: unknown };

/** Reads a bank's balances: its accounts, and its investments as one more account. */
@Injectable()
export class PluggyBalancesService {
	private readonly logger = new Logger(PluggyBalancesService.name);

	constructor(private readonly accounts: PluggyAccountsService) {}

	/** What the User can add. Investments that can't be read don't hide the rest. */
	async offered(session: PluggySession, itemId: string, bankName: string | null) {
		const accounts = await session.accounts(itemId);
		const { available, unavailable } = readAccounts(accounts);
		const { rows } = await this.readInvestments(session, itemId);
		const investments = rows ? investmentSnapshots({ itemId, name: bankName }, accounts, rows) : [];
		return {
			available: [...available, ...investments.filter((row) => row.currentBalance > 0)],
			unavailable: [...unavailable, ...(rows ? unknownReserve(accounts) : unreadInvestments())],
		};
	}

	/**
	 * Saves the balances and returns what Pluggy listed. `investmentsError` is set when the
	 * investment account could not be read: it keeps its last balance.
	 */
	async refresh(session: PluggySession, connection: Connection) {
		const { userId, pluggyItemId: itemId, institutionName: name } = connection;
		const accounts = await session.accounts(itemId);
		const added = await this.accounts.investments(userId, connection.id);
		const { rows, error } = await this.readInvestments(session, itemId);
		const invested = rows ? investedAmounts(accounts, rows) : added;
		const isInvestmentAdded = added.length > 0;
		const available = readAccounts(accounts).available.map((snapshot) =>
			isInvestmentAdded ? withoutInvested(snapshot, accounts, invested) : snapshot,
		);
		const investments = rows ? investmentSnapshots({ itemId, name }, accounts, rows) : [];
		await this.accounts.refresh(userId, connection.id, [...available, ...investments]);
		return { accounts, investmentsError: isInvestmentAdded ? error : null };
	}

	private async readInvestments(session: PluggySession, itemId: string): Promise<InvestmentsRead> {
		try {
			return { rows: await session.investments(itemId), error: null };
		} catch (error) {
			this.logger.warn(`Pluggy investments failed: ${pluggyErrorCode(error)}`);
			return { rows: null, error };
		}
	}
}

function withoutInvested(
	snapshot: PluggyAccountSnapshot,
	accounts: PluggyAccount[],
	invested: { currency: string; cents: number }[],
): PluggyAccountSnapshot {
	const account = accounts.find((row) => row.id === snapshot.pluggyAccountId);
	return { ...snapshot, currentBalance: balanceWithoutInvested(snapshot, account, invested) };
}

function unreadInvestments(): UnavailableAccount[] {
	return [{ name: "Investments", reason: "Pluggy could not read them. Try again later." }];
}
