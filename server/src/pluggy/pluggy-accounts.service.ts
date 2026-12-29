import { Inject, Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { AccountsService } from "../accounts/accounts.service";
import { isAssetType } from "../accounts/accounts.types";
import { DATABASE } from "../db/db.module";
import { bankAccount } from "../db/schema/bank-account";
import type { PluggyAccountSnapshot, PluggyAccountType } from "./pluggy.types";

const DISPLAY_GROUPS: Record<PluggyAccountType, string> = {
	checking: "cash",
	savings: "cash",
	credit: "credit",
	investment: "investment",
};

/** Writes Pluggy accounts onto BankAccounts; what the User renamed or typed stays. */
@Injectable()
export class PluggyAccountsService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly accounts: AccountsService,
	) {}

	/** Pluggy ids the User already added, on any of their banks. */
	async addedIds(userId: string) {
		const rows = await this.db
			.select({ pluggyAccountId: bankAccount.pluggyAccountId })
			.from(bankAccount)
			.where(eq(bankAccount.userId, userId));
		return new Set(rows.flatMap((row) => row.pluggyAccountId ?? []));
	}

	/** The last balance of each investment account added from a bank. */
	investments(userId: string, connectionId: string) {
		return this.db
			.select({ currency: bankAccount.isoCurrencyCode, cents: bankAccount.currentBalance })
			.from(bankAccount)
			.where(
				and(
					eq(bankAccount.userId, userId),
					eq(bankAccount.pluggyConnectionId, connectionId),
					eq(bankAccount.displayGroup, "investment"),
				),
			);
	}

	async add(userId: string, connectionId: string, snapshots: PluggyAccountSnapshot[]) {
		for (const snapshot of snapshots) {
			const [created] = await this.db
				.insert(bankAccount)
				.values({
					userId,
					pluggyConnectionId: connectionId,
					pluggyAccountId: snapshot.pluggyAccountId,
					source: "pluggy",
					name: snapshot.name,
					displayGroup: DISPLAY_GROUPS[snapshot.type],
					type: snapshot.type,
					mask: snapshot.mask,
					currentBalance: snapshot.currentBalance,
					availableBalance: snapshot.availableBalance,
					creditLimit: snapshot.creditLimit,
					isoCurrencyCode: snapshot.isoCurrencyCode,
					isAsset: isAssetType(snapshot.type),
					lastSyncedAt: new Date(),
				})
				.onConflictDoNothing({ target: [bankAccount.userId, bankAccount.pluggyAccountId] })
				.returning({ id: bankAccount.id });
			if (created) {
				await this.accounts.upsertSnapshot(userId, created.id, snapshot.currentBalance);
			}
		}
	}

	/** Updates the accounts already added; the ones the User skipped stay out. */
	async refresh(userId: string, connectionId: string, snapshots: PluggyAccountSnapshot[]) {
		const rows = await this.db
			.select()
			.from(bankAccount)
			.where(and(eq(bankAccount.userId, userId), eq(bankAccount.pluggyConnectionId, connectionId)));
		const byPluggyId = new Map(rows.map((row) => [row.pluggyAccountId, row]));
		for (const snapshot of snapshots) {
			const existing = byPluggyId.get(snapshot.pluggyAccountId);
			if (existing) await this.update(existing, snapshot);
		}
	}

	private async update(existing: typeof bankAccount.$inferSelect, snapshot: PluggyAccountSnapshot) {
		const isKept = (field: string) => existing.overriddenFields.includes(field);
		await this.db
			.update(bankAccount)
			.set({
				name: isKept("name") ? existing.name : snapshot.name,
				currentBalance: snapshot.currentBalance,
				availableBalance: snapshot.availableBalance,
				creditLimit: isKept("creditLimit") ? existing.creditLimit : snapshot.creditLimit,
				lastSyncedAt: new Date(),
				updatedAt: new Date(),
			})
			.where(eq(bankAccount.id, existing.id));
		await this.accounts.upsertSnapshot(existing.userId, existing.id, snapshot.currentBalance);
	}
}
