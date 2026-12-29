import { Inject, Injectable, Logger } from "@nestjs/common";
import { and, eq, isNotNull } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { AfterSyncService } from "../bank-sync/after-sync.service";
import { DATABASE } from "../db/db.module";
import { bankAccount } from "../db/schema/bank-account";
import { transaction } from "../db/schema/transaction";
import { FxService } from "../fx/fx.service";
import { splitPartTotals } from "../transactions/split-totals";
import { TransactionIngestService } from "../transactions/transaction-ingest.service";
import { toCents } from "./pluggy-account-snapshot";
import type { PluggyTransaction } from "./pluggy-answers";
import { changesOf, readFrom, type StoredTransaction } from "./pluggy-changes";
import type { PluggySession } from "./pluggy-client";
import { brasiliaDate } from "./pluggy-dates";
import { pluggyErrorCode } from "./pluggy-error";
import { chargedCents, type NativeAmount, pluggyIncoming } from "./pluggy-incoming";

type Account = {
	id: string;
	pluggyAccountId: string;
	isoCurrencyCode: string;
	isCard: boolean;
};

/** Reads each connected account's Transactions and saves what changed at the bank. */
@Injectable()
export class PluggyTransactionsService {
	private readonly logger = new Logger(PluggyTransactionsService.name);

	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly ingest: TransactionIngestService,
		private readonly afterSync: AfterSyncService,
		private readonly fx: FxService,
	) {}

	/** An account that fails keeps what it had, does not stop the others, and is thrown last. */
	async sync(
		session: PluggySession,
		connection: { id: string; userId: string },
		returned: { id: string }[],
	) {
		// An account the bank no longer lists keeps its history: an empty read would remove it.
		const returnedIds = new Set(returned.map((row) => row.id));
		const accounts = (await this.accountsOf(connection)).filter((account) =>
			returnedIds.has(account.pluggyAccountId),
		);
		const failures: unknown[] = [];
		for (const account of accounts) {
			try {
				await this.syncAccount(session, connection.userId, account);
			} catch (error) {
				this.logger.warn(`Pluggy Transactions failed: ${pluggyErrorCode(error)}`);
				failures.push(error);
			}
		}
		// A card's balance holds parcelas not billed yet, so its past can't be worked back.
		const estimated = accounts.filter((account) => !account.isCard).map((account) => account.id);
		await this.afterSync.run(connection.userId, estimated);
		if (failures.length > 0) throw failures[0];
	}

	private async syncAccount(session: PluggySession, userId: string, account: Account) {
		const today = brasiliaDate(new Date());
		const stored = await this.storedOn(userId, account.id);
		const rows = await session.transactions(account.pluggyAccountId, readFrom(stored, today));
		const incoming = [];
		const skippedIds: string[] = [];
		for (const row of rows) {
			const isDue = brasiliaDate(row.date) <= today;
			const native = isDue ? await this.nativeAmount(row, account.isoCurrencyCode) : null;
			if (native) incoming.push(pluggyIncoming(row, account, native));
			else skippedIds.push(row.id);
		}
		const changes = changesOf({ incoming, skippedIds, stored, today });
		await this.ingest.apply(userId, { idColumn: "pluggyTransactionId", ...changes });
	}

	/** Null when the bank gave no amount in the account's currency and no rate is known for it. */
	private async nativeAmount(
		row: PluggyTransaction,
		accountCurrency: string,
	): Promise<NativeAmount | null> {
		const charged = chargedCents(row, accountCurrency);
		if (charged !== null) return { cents: charged, isEstimate: false };
		const currency = row.currencyCode?.toUpperCase() ?? accountCurrency;
		const cents = await this.fx.convert(
			Math.abs(toCents(row.amount)),
			currency,
			accountCurrency,
			brasiliaDate(row.date),
		);
		return cents === null ? null : { cents, isEstimate: true };
	}

	private async storedOn(userId: string, bankAccountId: string): Promise<StoredTransaction[]> {
		const rows = await this.db
			.select({
				id: transaction.id,
				pluggyTransactionId: transaction.pluggyTransactionId,
				amount: transaction.amount,
				date: transaction.date,
				name: transaction.name,
			})
			.from(transaction)
			.where(
				and(
					eq(transaction.userId, userId),
					eq(transaction.bankAccountId, bankAccountId),
					isNotNull(transaction.pluggyTransactionId),
				),
			);
		const splitTotals = await splitPartTotals(
			this.db,
			userId,
			rows.map((row) => row.id),
		);
		return rows.flatMap(({ id, pluggyTransactionId, amount, ...row }) =>
			pluggyTransactionId
				? [{ ...row, pluggyTransactionId, amount: amount + (splitTotals.get(id) ?? 0) }]
				: [],
		);
	}

	private async accountsOf(connection: { id: string; userId: string }): Promise<Account[]> {
		const rows = await this.db
			.select({
				id: bankAccount.id,
				pluggyAccountId: bankAccount.pluggyAccountId,
				isoCurrencyCode: bankAccount.isoCurrencyCode,
				displayGroup: bankAccount.displayGroup,
			})
			.from(bankAccount)
			.where(
				and(
					eq(bankAccount.userId, connection.userId),
					eq(bankAccount.pluggyConnectionId, connection.id),
				),
			);
		return rows.flatMap(({ pluggyAccountId, displayGroup, ...row }) =>
			pluggyAccountId ? [{ ...row, pluggyAccountId, isCard: displayGroup === "credit" }] : [],
		);
	}
}
