import { Inject, Injectable, Logger } from "@nestjs/common";
import { and, eq, inArray, notInArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { bankAccount } from "../db/schema/bank-account";
import { cardStatement } from "../db/schema/card-statement";
import { LiabilitiesSyncService } from "../liabilities/liabilities-sync.service";
import type { PluggyAccount } from "./pluggy-answers";
import { type BillStatement, closeDayFromBank, dueDayFromBank, statementsOf } from "./pluggy-bills";
import type { PluggySession } from "./pluggy-client";
import { brasiliaDate } from "./pluggy-dates";
import { pluggyErrorCode } from "./pluggy-error";

type Card = typeof bankAccount.$inferSelect;

/** Turns a card's closed bills into Statements and Card terms. */
@Injectable()
export class PluggyCardBillsService {
	private readonly logger = new Logger(PluggyCardBillsService.name);

	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly liabilities: LiabilitiesSyncService,
	) {}

	/** Bills are optional: a bank that fails to list them still syncs the rest. */
	async sync(
		session: PluggySession,
		connection: { id: string; userId: string },
		accounts: PluggyAccount[],
	) {
		for (const card of await this.cardsOf(connection)) {
			const account = accounts.find((row) => row.id === card.pluggyAccountId);
			if (!account) continue;
			try {
				await this.syncCard(session, card, account);
			} catch (error) {
				this.logger.warn(`Pluggy bills failed: ${pluggyErrorCode(error)}`);
			}
		}
	}

	private async syncCard(session: PluggySession, card: Card, account: PluggyAccount) {
		const bills = await session.bills(account.id);
		const bankCloseDay = closeDayFromBank(bills);
		await this.liabilities.updateTerms(card, {
			statementCloseDay: bankCloseDay,
			paymentDueDay: dueDayFromBank(bills, account.creditData?.balanceDueDate),
		});
		const statements = statementsOf(
			bills,
			card.statementCloseDay ?? bankCloseDay,
			brasiliaDate(new Date()),
		);
		await this.removeMoved(card, statements);
		for (const statement of statements) {
			await this.liabilities.saveStatement(card, "pluggy", statement);
		}
	}

	/** A bill whose close date changed is the same bill, so its old Statement goes. */
	private async removeMoved(card: Card, statements: BillStatement[]) {
		if (statements.length === 0) return;
		await this.db.delete(cardStatement).where(
			and(
				eq(cardStatement.userId, card.userId),
				eq(cardStatement.bankAccountId, card.id),
				eq(cardStatement.source, "pluggy"),
				inArray(
					cardStatement.dueDate,
					statements.map((row) => row.dueDate),
				),
				notInArray(
					cardStatement.periodEnd,
					statements.map((row) => row.periodEnd),
				),
			),
		);
	}

	private cardsOf(connection: { id: string; userId: string }) {
		return this.db
			.select()
			.from(bankAccount)
			.where(
				and(
					eq(bankAccount.userId, connection.userId),
					eq(bankAccount.pluggyConnectionId, connection.id),
					eq(bankAccount.displayGroup, "credit"),
				),
			);
	}
}
