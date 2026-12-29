import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { and, eq, inArray, ne } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { bankAccount } from "../db/schema/bank-account";
import { pluggyConnection } from "../db/schema/pluggy-connection";
import { type AccountQuestion, matchAccounts, type StoredAccount } from "./account-matching";
import type { RenewalResult } from "./pluggy.types";
import { readAccounts } from "./pluggy-account-snapshot";
import { PluggyCredentialsService } from "./pluggy-credentials.service";
import { investmentAccountId } from "./pluggy-investments";
import { accessErrorOf } from "./pluggy-item-state";
import { PluggySyncService } from "./pluggy-sync.service";

type Connection = typeof pluggyConnection.$inferSelect;
/** The User's answers: the new account each stored one is, or null when it is none of them. */
type Choices = Record<string, string | null>;

/** Puts a renewed authorization, often with a new Item ID, behind the accounts already here. */
@Injectable()
export class PluggyRenewalService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly credentials: PluggyCredentialsService,
		private readonly sync: PluggySyncService,
	) {}

	/** Changes nothing until every account is matched; what is unclear comes back as questions. */
	async renew(
		userId: string,
		connectionId: string,
		{ itemId, choices = {} }: { itemId: string; choices?: Choices },
	): Promise<RenewalResult> {
		const connection = await this.sync.owned(userId, connectionId);
		await this.assertUnused(connection, itemId);
		const session = await this.credentials.signIn(userId);
		if (accessErrorOf(await session.item(itemId))) {
			throw new BadRequestException(
				"Pluggy has no access to this bank yet. Renew it in Pluggy Passport first.",
			);
		}
		const { available } = readAccounts(await session.accounts(itemId));
		const all = await this.storedAccounts(connection);
		const [investments, stored] = [
			all.filter(isInvestment),
			all.filter((row) => !isInvestment(row)),
		];
		const { matches, questions, isKnownBank } = matchAccounts(stored, available);
		if (stored.length > 0 && !isKnownBank) {
			throw new BadRequestException(
				`This connection has none of your ${connection.institutionName} accounts.`,
			);
		}
		const open = questions.filter(({ account }) => choices[account.id] === undefined);
		if (open.length > 0) {
			return { bankName: connection.institutionName, questions: open.map(questionDto) };
		}
		const answered = answers(questions, choices);
		const moved = investments.map(
			(row) => [row.id, investmentAccountId(itemId, row.isoCurrencyCode)] as const,
		);
		const renewed = await this.save(
			connection,
			itemId,
			new Map([...matches, ...answered, ...moved]),
		);
		await this.sync.refreshNow(session, renewed);
		return { bankName: connection.institutionName, questions: [] };
	}

	private async assertUnused(connection: Connection, itemId: string) {
		const [other] = await this.db
			.select({ bankName: pluggyConnection.institutionName })
			.from(pluggyConnection)
			.where(
				and(
					eq(pluggyConnection.userId, connection.userId),
					eq(pluggyConnection.pluggyItemId, itemId),
					ne(pluggyConnection.id, connection.id),
				),
			)
			.limit(1);
		if (other) {
			throw new ConflictException(`This connection is already used for ${other.bankName}.`);
		}
	}

	private storedAccounts(connection: Connection) {
		return this.db
			.select({
				id: bankAccount.id,
				name: bankAccount.name,
				type: bankAccount.type,
				mask: bankAccount.mask,
				isoCurrencyCode: bankAccount.isoCurrencyCode,
				pluggyAccountId: bankAccount.pluggyAccountId,
			})
			.from(bankAccount)
			.where(
				and(
					eq(bankAccount.userId, connection.userId),
					eq(bankAccount.pluggyConnectionId, connection.id),
				),
			);
	}

	/** Old ids are cleared first, so two accounts can trade ids without breaking the unique index. */
	private save(connection: Connection, itemId: string, matches: Map<string, string>) {
		return this.db.transaction(async (tx) => {
			const own = eq(bankAccount.userId, connection.userId);
			await tx
				.update(bankAccount)
				.set({ pluggyAccountId: null })
				.where(and(own, inArray(bankAccount.id, [...matches.keys()])));
			for (const [id, pluggyAccountId] of matches) {
				await tx
					.update(bankAccount)
					.set({ pluggyAccountId, updatedAt: new Date() })
					.where(and(own, eq(bankAccount.id, id)));
			}
			const [renewed] = await tx
				.update(pluggyConnection)
				.set({
					pluggyItemId: itemId,
					status: "active",
					errorCode: null,
					accessEndsOn: null,
					updatedAt: new Date(),
				})
				.where(eq(pluggyConnection.id, connection.id))
				.returning();
			return renewed ?? connection;
		});
	}
}

function isInvestment(account: StoredAccount) {
	return account.type === "investment";
}

function answers(questions: AccountQuestion[], choices: Choices) {
	const answered = new Map<string, string>();
	for (const { account, candidates } of questions) {
		const choice = choices[account.id];
		if (!choice) continue;
		const isOffered = candidates.some((row) => row.pluggyAccountId === choice);
		if (!isOffered || [...answered.values()].includes(choice)) {
			throw new BadRequestException("Pick a different account for each one.");
		}
		answered.set(account.id, choice);
	}
	return answered;
}

function questionDto({ account, candidates }: AccountQuestion) {
	return {
		account: { id: account.id, name: account.name, mask: account.mask },
		candidates: candidates.map(
			({ pluggyAccountId, name, type, mask, currentBalance, isoCurrencyCode }) => ({
				pluggyAccountId,
				name,
				type,
				mask,
				currentBalance,
				isoCurrencyCode,
			}),
		),
	};
}
