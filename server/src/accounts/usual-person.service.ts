import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { bankAccount } from "../db/schema/bank-account";
import { transaction } from "../db/schema/transaction";

/** Marks what a BankAccount already has; new Transactions take its usual person on arrival. */
@Injectable()
export class UsualPersonService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	/** Gives the BankAccount's Shared Transactions to its usual person; others keep theirs. */
	async markPast(userId: string, accountId: string) {
		const [account] = await this.db
			.select({ usualPersonId: bankAccount.usualPersonId })
			.from(bankAccount)
			.where(and(eq(bankAccount.userId, userId), eq(bankAccount.id, accountId)))
			.limit(1);
		if (!account) throw new NotFoundException("BankAccount not found");
		if (!account.usualPersonId) {
			throw new BadRequestException("Pick a usual person first");
		}
		const marked = await this.db
			.update(transaction)
			.set({ personId: account.usualPersonId, updatedAt: new Date() })
			.where(
				and(
					eq(transaction.userId, userId),
					eq(transaction.bankAccountId, accountId),
					isNull(transaction.personId),
				),
			)
			.returning({ id: transaction.id });
		return { updated: marked.length };
	}
}
