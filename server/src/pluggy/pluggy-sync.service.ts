import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { pluggyConnection } from "../db/schema/pluggy-connection";
import { PerUserQueue } from "./per-user-queue";
import { readAccounts } from "./pluggy-account-snapshot";
import { PluggyAccountsService } from "./pluggy-accounts.service";
import { PluggyCardBillsService } from "./pluggy-card-bills.service";
import type { PluggySession } from "./pluggy-client";
import { PluggyCredentialsService } from "./pluggy-credentials.service";
import { isRefusedCredentials, pluggyErrorCode } from "./pluggy-error";
import { accessErrorOf, itemState } from "./pluggy-item-state";
import { PluggyTransactionsService } from "./pluggy-transactions.service";

type Connection = typeof pluggyConnection.$inferSelect;
type Outcome = Partial<Pick<Connection, "errorCode" | "bankReadAt" | "accessEndsOn">>;

const CHECK_EVERY_MS = 6 * 3_600_000;

@Injectable()
export class PluggySyncService {
	private readonly logger = new Logger(PluggySyncService.name);
	private readonly queue = new PerUserQueue();
	private readonly checks = new Map<string, Promise<{ checked: number }>>();

	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly credentials: PluggyCredentialsService,
		private readonly accounts: PluggyAccountsService,
		private readonly bills: PluggyCardBillsService,
		private readonly transactions: PluggyTransactionsService,
	) {}

	/** Refreshes every bank still on. One that fails keeps its error and does not stop the rest. */
	async syncAll(userId: string) {
		return this.queue.run(userId, async () => ({
			connections: await this.refreshEach(userId, await this.active(userId)),
		}));
	}

	/** Checks the banks last checked over six hours ago; tabs opened together share one check. */
	check(userId: string) {
		const running = this.checks.get(userId);
		if (running) return running;
		const check = this.queue
			.run(userId, async () => {
				const due = await this.claimDue(userId);
				await this.refreshEach(userId, due);
				return { checked: due.length };
			})
			.finally(() => this.checks.delete(userId));
		this.checks.set(userId, check);
		return check;
	}

	/** Tries again every bank that stopped because Pluggy refused the old credentials. */
	async retryRefused(userId: string) {
		await this.queue.run(userId, async () => {
			const active = await this.active(userId);
			const refused = active.filter((row) => row.errorCode && isRefusedCredentials(row.errorCode));
			await this.refreshEach(userId, refused);
		});
	}

	async sync(userId: string, connectionId: string) {
		const connection = await this.owned(userId, connectionId);
		if (connection.status === "disconnected") return { ok: true, skipped: true };
		await this.refreshNow(await this.credentials.signIn(userId), connection);
		return { ok: true, skipped: false };
	}

	/** Refreshes one bank once the User's other checks are done, and throws when it fails. */
	refreshNow(session: PluggySession, connection: Connection) {
		return this.queue.run(connection.userId, () => this.refresh(session, connection));
	}

	async owned(userId: string, id: string) {
		const [row] = await this.db
			.select()
			.from(pluggyConnection)
			.where(and(eq(pluggyConnection.userId, userId), eq(pluggyConnection.id, id)))
			.limit(1);
		if (!row) throw new NotFoundException("Pluggy connection not found");
		return row;
	}

	private active(userId: string) {
		return this.db
			.select()
			.from(pluggyConnection)
			.where(and(eq(pluggyConnection.userId, userId), eq(pluggyConnection.status, "active")))
			.orderBy(asc(pluggyConnection.createdAt));
	}

	/** Marks the due banks as checked in the same statement, so nobody else takes them too. */
	private claimDue(userId: string) {
		const now = new Date();
		return this.db
			.update(pluggyConnection)
			.set({ checkedAt: now })
			.where(
				and(
					eq(pluggyConnection.userId, userId),
					eq(pluggyConnection.status, "active"),
					or(
						isNull(pluggyConnection.checkedAt),
						lt(pluggyConnection.checkedAt, new Date(now.getTime() - CHECK_EVERY_MS)),
					),
				),
			)
			.returning();
	}

	/** How many refreshed; each of the others keeps why it did not. */
	private async refreshEach(userId: string, connections: Connection[]) {
		if (connections.length === 0) return 0;
		const session = await this.sessionFor(userId, connections);
		if (!session) return 0;
		let count = 0;
		for (const connection of connections) {
			try {
				await this.refresh(session, connection);
				count += 1;
			} catch (error) {
				this.logger.warn(`Pluggy refresh failed: ${pluggyErrorCode(error)}`);
			}
		}
		return count;
	}

	/** Null when Pluggy refuses the credentials: then every bank carries that error. */
	private async sessionFor(userId: string, connections: Connection[]) {
		try {
			return await this.credentials.signIn(userId);
		} catch (error) {
			const errorCode = pluggyErrorCode(error);
			this.logger.warn(`Pluggy sign-in failed: ${errorCode}`);
			for (const connection of connections) await this.saveOutcome(connection, { errorCode });
			return null;
		}
	}

	/** Reads one bank and saves it; a failure is stored on the connection and thrown. */
	private async refresh(session: PluggySession, connection: Connection) {
		try {
			const item = await session.item(connection.pluggyItemId);
			// Without access Pluggy has nothing new, and an empty answer must not remove history.
			if (!accessErrorOf(item)) await this.readBank(session, connection);
			await this.saveOutcome(connection, itemState(item));
		} catch (error) {
			await this.saveOutcome(connection, { errorCode: pluggyErrorCode(error) });
			throw error;
		}
	}

	private async readBank(session: PluggySession, connection: Connection) {
		const accounts = await session.accounts(connection.pluggyItemId);
		const { available } = readAccounts(accounts);
		await this.accounts.refresh(connection.userId, connection.id, available);
		await this.bills.sync(session, connection, accounts);
		await this.transactions.sync(session, connection, accounts);
	}

	private async saveOutcome(connection: Connection, outcome: Outcome) {
		const now = new Date();
		await this.db
			.update(pluggyConnection)
			.set({ ...outcome, checkedAt: now, updatedAt: now })
			.where(eq(pluggyConnection.id, connection.id));
	}
}
