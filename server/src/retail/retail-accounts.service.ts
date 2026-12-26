import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { retailAccount } from "../db/schema/retail-account";
import type { RetailAccountDto, SyncState } from "./retail.types";
import type { RetailStore } from "./stores";

const INTERRUPTED_AFTER_MS = 60 * 60 * 1000;

type AccountRow = typeof retailAccount.$inferSelect;
type ConnectInput = { store: RetailStore; label: string; accountKey: string | null };

@Injectable()
export class RetailAccountsService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	async list(userId: string): Promise<RetailAccountDto[]> {
		const rows = await this.db
			.select()
			.from(retailAccount)
			.where(eq(retailAccount.userId, userId))
			.orderBy(asc(retailAccount.createdAt), asc(retailAccount.id));
		return rows.map(toDto);
	}

	/** Connecting the same store login again returns the account it already has. */
	async connect(userId: string, input: ConnectInput) {
		const [created] = await this.db
			.insert(retailAccount)
			.values({ ...input, userId })
			.onConflictDoNothing()
			.returning();
		if (created) {
			return toDto(created);
		}
		const [existing] = await this.db
			.select()
			.from(retailAccount)
			.where(
				and(
					eq(retailAccount.userId, userId),
					eq(retailAccount.store, input.store),
					eq(retailAccount.accountKey, input.accountKey ?? ""),
				),
			);
		if (!existing) {
			throw new NotFoundException("Store account not found");
		}
		return toDto(existing);
	}

	rename(userId: string, id: string, label: string) {
		return this.update(userId, id, { label });
	}

	setSyncState(userId: string, id: string, state: SyncState, error: string | undefined) {
		const now = new Date();
		return this.update(userId, id, {
			syncState: state,
			syncError: state === "sign_in" || state === "failed" ? (error ?? null) : null,
			syncStateAt: now,
			...(state === "synced" ? { lastSyncedAt: now } : {}),
		});
	}

	/** Its orders go with it. Transactions already split stay split. */
	async disconnect(userId: string, id: string) {
		const [row] = await this.db
			.delete(retailAccount)
			.where(and(eq(retailAccount.userId, userId), eq(retailAccount.id, id)))
			.returning({ id: retailAccount.id });
		if (!row) {
			throw new NotFoundException("Store account not found");
		}
		return { success: true };
	}

	async assertOwned(userId: string, id: string) {
		const [row] = await this.db
			.select({ id: retailAccount.id })
			.from(retailAccount)
			.where(and(eq(retailAccount.userId, userId), eq(retailAccount.id, id)));
		if (!row) {
			throw new NotFoundException("Store account not found");
		}
	}

	private async update(userId: string, id: string, values: Partial<AccountRow>) {
		const [row] = await this.db
			.update(retailAccount)
			.set(values)
			.where(and(eq(retailAccount.userId, userId), eq(retailAccount.id, id)))
			.returning();
		if (!row) {
			throw new NotFoundException("Store account not found");
		}
		return toDto(row);
	}
}

/** Chrome can close halfway through a sync, and then nothing reports the end of it. */
function toDto(row: AccountRow): RetailAccountDto {
	const isInterrupted =
		row.syncState === "syncing" && Date.now() - row.syncStateAt.getTime() > INTERRUPTED_AFTER_MS;
	return {
		id: row.id,
		store: row.store as RetailStore,
		label: row.label,
		syncState: isInterrupted ? "failed" : (row.syncState as SyncState),
		syncError: isInterrupted ? "The last sync was interrupted" : row.syncError,
		lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
	};
}
