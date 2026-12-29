import { BadRequestException, Inject, Injectable, Logger } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { pluggyConnection } from "../db/schema/pluggy-connection";
import type { FoundAccounts, PluggyCredentials, PluggyStatusDto } from "./pluggy.types";
import { PluggyAccountsService } from "./pluggy-accounts.service";
import { PluggyBalancesService } from "./pluggy-balances.service";
import { PluggyCredentialsService } from "./pluggy-credentials.service";
import { pluggyErrorCode } from "./pluggy-error";
import { PluggySyncService } from "./pluggy-sync.service";

type FindInput = { itemId: string; bankName?: string; credentials?: PluggyCredentials };
type ConnectInput = FindInput & { bankName: string; accountIds: string[] };

/** Connects a bank, one Item ID at a time, and turns connections off and on. */
@Injectable()
export class PluggyConnectionsService {
	private readonly logger = new Logger(PluggyConnectionsService.name);

	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly credentials: PluggyCredentialsService,
		private readonly accounts: PluggyAccountsService,
		private readonly balances: PluggyBalancesService,
		private readonly sync: PluggySyncService,
	) {}

	async status(userId: string): Promise<PluggyStatusDto> {
		const connections = await this.db
			.select({
				id: pluggyConnection.id,
				bankName: pluggyConnection.institutionName,
				status: pluggyConnection.status,
			})
			.from(pluggyConnection)
			.where(eq(pluggyConnection.userId, userId))
			.orderBy(asc(pluggyConnection.createdAt));
		return { hasCredentials: await this.credentials.isSaved(userId), connections };
	}

	/** Lists what the bank has that is not added yet. Saves nothing. */
	async find(userId: string, input: FindInput): Promise<FoundAccounts> {
		const { available, unavailable } = await this.offered(userId, input);
		const connection = await this.byItemId(userId, input.itemId);
		return {
			bankName: connection?.institutionName ?? null,
			accounts: available.map(
				({ pluggyAccountId, name, type, mask, currentBalance, isoCurrencyCode }) => ({
					pluggyAccountId,
					name,
					type,
					mask,
					currentBalance,
					isoCurrencyCode,
				}),
			),
			unavailable,
		};
	}

	/** Adds the chosen accounts; credentials and connection are saved only once Pluggy answered. */
	async connect(userId: string, input: ConnectInput) {
		const { session, available } = await this.offered(userId, input);
		const chosen = available.filter((row) => input.accountIds.includes(row.pluggyAccountId));
		if (chosen.length === 0 || chosen.length !== input.accountIds.length) {
			throw new BadRequestException("Those accounts changed. Find accounts again.");
		}
		const connection = await this.save(userId, input);
		await this.accounts.add(userId, connection.id, chosen);
		// The accounts stay when this first read fails; the next refresh tries again.
		await this.sync.refreshNow(session, connection).catch((error: unknown) => {
			this.logger.warn(`First Pluggy read failed: ${pluggyErrorCode(error)}`);
		});
		return { id: connection.id, bankName: connection.institutionName, accounts: chosen.length };
	}

	/** Saves new credentials once Pluggy accepts them, then tries the banks the old ones stopped. */
	async replaceCredentials(userId: string, credentials: PluggyCredentials) {
		await this.credentials.replace(userId, credentials);
		await this.sync.retryRefused(userId);
		return { success: true };
	}

	async disconnect(userId: string, id: string) {
		await this.setStatus(await this.sync.owned(userId, id), "disconnected");
		return { success: true };
	}

	async reconnect(userId: string, id: string) {
		const connection = await this.sync.owned(userId, id);
		await this.setStatus(connection, "active");
		await this.sync.sync(userId, id);
		return { success: true };
	}

	private async offered(userId: string, { itemId, bankName, credentials }: FindInput) {
		const session = await this.credentials.signIn(userId, credentials);
		await session.item(itemId);
		const { available, unavailable } = await this.balances.offered(
			session,
			itemId,
			bankName ?? null,
		);
		const added = await this.accounts.addedIds(userId);
		return {
			session,
			available: available.filter((row) => !added.has(row.pluggyAccountId)),
			unavailable,
		};
	}

	private save(userId: string, { itemId, bankName, credentials }: ConnectInput) {
		return this.db.transaction(async (tx) => {
			if (credentials) await this.credentials.save(tx, userId, credentials);
			const now = new Date();
			const values = {
				institutionName: bankName,
				status: "active",
				// Keeps the check on open away while the first read runs.
				checkedAt: now,
				updatedAt: now,
			};
			const [row] = await tx
				.insert(pluggyConnection)
				.values({ ...values, userId, pluggyItemId: itemId })
				.onConflictDoUpdate({
					target: [pluggyConnection.userId, pluggyConnection.pluggyItemId],
					set: values,
				})
				.returning();
			if (!row) throw new BadRequestException("Could not save the connection");
			return row;
		});
	}

	private async byItemId(userId: string, itemId: string) {
		const [row] = await this.db
			.select()
			.from(pluggyConnection)
			.where(and(eq(pluggyConnection.userId, userId), eq(pluggyConnection.pluggyItemId, itemId)))
			.limit(1);
		return row ?? null;
	}

	private async setStatus(connection: { id: string }, status: "active" | "disconnected") {
		await this.db
			.update(pluggyConnection)
			.set({ status, errorCode: null, updatedAt: new Date() })
			.where(eq(pluggyConnection.id, connection.id));
	}
}
