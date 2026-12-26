import { BadRequestException } from "@nestjs/common";
import { and, count, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { householdPerson } from "../db/schema/household-person";
import { transaction } from "../db/schema/transaction";

/** Throws unless every person is in the household; null (Shared) always passes. */
export async function assertPeople(
	db: PostgresJsDatabase,
	userId: string,
	personIds: (string | null | undefined)[],
) {
	const ids = [...new Set(personIds.filter((id) => id != null))];
	if (ids.length === 0) return;
	const found = await db
		.select({ id: householdPerson.id })
		.from(householdPerson)
		.where(and(eq(householdPerson.userId, userId), inArray(householdPerson.id, ids)));
	if (found.length < ids.length) {
		throw new BadRequestException("Person not found");
	}
}

/**
 * Marks Transactions to a person, or as Shared with null. Refunds linked to them follow, so an
 * expense and the Money that came back always net out for the same person.
 */
export async function markPerson(
	db: PostgresJsDatabase,
	userId: string,
	transactionIds: string[],
	personId: string | null,
) {
	const mark = { personId, updatedAt: new Date() };
	const marked = await db
		.update(transaction)
		.set(mark)
		.where(and(eq(transaction.userId, userId), inArray(transaction.id, transactionIds)))
		.returning({ id: transaction.id });
	await db
		.update(transaction)
		.set(mark)
		.where(and(eq(transaction.userId, userId), inArray(transaction.refundOfId, transactionIds)));
	return marked.length;
}

/** How many Transactions are marked to each person, by person id. */
export async function transactionCounts(db: PostgresJsDatabase, userId: string) {
	const rows = await db
		.select({ personId: transaction.personId, total: count() })
		.from(transaction)
		.where(and(eq(transaction.userId, userId), isNotNull(transaction.personId)))
		.groupBy(transaction.personId);
	return new Map(rows.map((row) => [row.personId, row.total]));
}

/** How many Shared Transactions each of the BankAccounts has. */
export async function sharedCountsByAccount(
	db: PostgresJsDatabase,
	userId: string,
	accountIds: string[],
) {
	if (accountIds.length === 0) return new Map<string | null, number>();
	const rows = await db
		.select({ accountId: transaction.bankAccountId, total: count() })
		.from(transaction)
		.where(
			and(
				eq(transaction.userId, userId),
				inArray(transaction.bankAccountId, accountIds),
				isNull(transaction.personId),
			),
		)
		.groupBy(transaction.bankAccountId);
	return new Map(rows.map((row) => [row.accountId, row.total]));
}
