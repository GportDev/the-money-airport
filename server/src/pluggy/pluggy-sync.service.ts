import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { pluggyConnection } from "../db/schema/pluggy-connection";
import { readAccounts } from "./pluggy-account-snapshot";
import { PluggyAccountsService } from "./pluggy-accounts.service";
import { PluggyCardBillsService } from "./pluggy-card-bills.service";
import type { PluggySession } from "./pluggy-client";
import { PluggyCredentialsService } from "./pluggy-credentials.service";
import { pluggyErrorCode } from "./pluggy-error";
import { PluggyTransactionsService } from "./pluggy-transactions.service";

type Connection = typeof pluggyConnection.$inferSelect;

@Injectable()
export class PluggySyncService {
	private readonly logger = new Logger(PluggySyncService.name);

	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly credentials: PluggyCredentialsService,
		private readonly accounts: PluggyAccountsService,
		private readonly bills: PluggyCardBillsService,
		private readonly transactions: PluggyTransactionsService,
	) {}

	/** Refreshes every bank still on. One that fails keeps its error and does not stop the rest. */
	async syncAll(userId: string) {
		const connections = await this.db
			.select()
			.from(pluggyConnection)
			.where(and(eq(pluggyConnection.userId, userId), eq(pluggyConnection.status, "active")))
			.orderBy(asc(pluggyConnection.createdAt));
		if (connections.length === 0) return { connections: 0 };
		const session = await this.sessionFor(userId, connections);
		if (!session) return { connections: 0 };
		let count = 0;
		for (const connection of connections) {
			if (await this.tryRefresh(session, connection)) count += 1;
		}
		return { connections: count };
	}

	async sync(userId: string, connectionId: string) {
		const connection = await this.owned(userId, connectionId);
		if (connection.status === "disconnected") return { ok: true, skipped: true };
		await this.refresh(await this.credentials.signIn(userId), connection);
		return { ok: true, skipped: false };
	}

	/** Reads one bank and saves it; a failure is stored on the connection and thrown. */
	async refresh(session: PluggySession, connection: Connection) {
		try {
			const item = await session.item(connection.pluggyItemId);
			const accounts = await session.accounts(connection.pluggyItemId);
			await this.accounts.refresh(
				connection.userId,
				connection.id,
				readAccounts(accounts).available,
			);
			await this.bills.sync(session, connection, accounts);
			await this.transactions.sync(session, connection);
			await this.saveOutcome(connection, item.error?.code ?? null);
		} catch (error) {
			await this.saveOutcome(connection, pluggyErrorCode(error));
			throw error;
		}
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

	/** Null when Pluggy refuses the credentials: then every bank carries that error. */
	private async sessionFor(userId: string, connections: Connection[]) {
		try {
			return await this.credentials.signIn(userId);
		} catch (error) {
			const code = pluggyErrorCode(error);
			this.logger.warn(`Pluggy sign-in failed: ${code}`);
			for (const connection of connections) await this.saveOutcome(connection, code);
			return null;
		}
	}

	/** False when it failed; the connection then holds why. */
	async tryRefresh(session: PluggySession, connection: Connection) {
		try {
			await this.refresh(session, connection);
			return true;
		} catch (error) {
			this.logger.warn(`Pluggy refresh failed: ${pluggyErrorCode(error)}`);
			return false;
		}
	}

	private async saveOutcome(connection: Connection, errorCode: string | null) {
		await this.db
			.update(pluggyConnection)
			.set({ errorCode, updatedAt: new Date() })
			.where(eq(pluggyConnection.id, connection.id));
	}
}
