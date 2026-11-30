import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, between, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { forecastOneOff } from "../db/schema/forecast";
import { transaction } from "../db/schema/transaction";
import { addDays } from "../forecast/dates";

/** CONTEXT One-off: a Transaction matches within 5% of the amount and 7 days of the date. */
const MATCH_AMOUNT_TOLERANCE = 0.05;
const MATCH_WINDOW_DAYS = 7;
const CANDIDATE_LIMIT = 10;

type Row = typeof transaction.$inferSelect;

/**
 * Links the two sides of a transfer between currencies (dollars out, Reais in). Both become
 * Transfers, so Budget, Spending, and Reports leave them out; the pair gives the effective rate.
 */
@Injectable()
export class TransactionTransfersService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	async link(userId: string, id: string, otherId: string) {
		const [first, second] = await Promise.all([
			this.owned(userId, id),
			this.owned(userId, otherId),
		]);
		assertCrossCurrencyPair(first, second);
		await this.db.transaction(async (tx) => {
			for (const [row, other] of [
				[first, second],
				[second, first],
			] as const) {
				await tx
					.update(transaction)
					.set({
						linkedTransferId: other.id,
						tags: ["transfer"],
						tagsLocked: true,
						updatedAt: new Date(),
					})
					.where(and(eq(transaction.userId, userId), eq(transaction.id, row.id)));
				await markPlannedSideDone(tx, userId, row);
			}
		});
	}

	/** Money moving the other way, in another currency, within a week. */
	async candidateIds(userId: string, id: string) {
		const row = await this.owned(userId, id);
		const found = await this.db
			.select({ id: transaction.id })
			.from(transaction)
			.where(
				and(
					eq(transaction.userId, userId),
					ne(transaction.isoCurrencyCode, row.isoCurrencyCode),
					row.amount < 0 ? sql`${transaction.amount} > 0` : sql`${transaction.amount} < 0`,
					between(
						transaction.date,
						addDays(row.date, -MATCH_WINDOW_DAYS),
						addDays(row.date, MATCH_WINDOW_DAYS),
					),
					isNull(transaction.linkedTransferId),
				),
			)
			.limit(CANDIDATE_LIMIT);
		return found.map((entry) => entry.id);
	}

	private async owned(userId: string, id: string) {
		const [row] = await this.db
			.select()
			.from(transaction)
			.where(and(eq(transaction.userId, userId), eq(transaction.id, id)))
			.limit(1);
		if (!row) throw new NotFoundException("Transaction not found");
		return row;
	}
}

function assertCrossCurrencyPair(first: Row, second: Row) {
	if (first.id === second.id || first.bankAccountId === second.bankAccountId) {
		throw new BadRequestException("A transfer links two different accounts");
	}
	if (first.isoCurrencyCode === second.isoCurrencyCode) {
		throw new BadRequestException("Link Transactions in two different currencies");
	}
	if (Math.sign(first.amount) === Math.sign(second.amount)) {
		throw new BadRequestException("One side sends Money and the other receives it");
	}
}

type Tx = Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

/** The planned side of this transfer (an expected One-off) is now done. */
async function markPlannedSideDone(tx: Tx, userId: string, row: Row) {
	const candidates = await tx
		.select()
		.from(forecastOneOff)
		.where(
			and(
				eq(forecastOneOff.userId, userId),
				eq(forecastOneOff.status, "expected"),
				isNull(forecastOneOff.matchedTransactionId),
				between(
					forecastOneOff.date,
					addDays(row.date, -MATCH_WINDOW_DAYS),
					addDays(row.date, MATCH_WINDOW_DAYS),
				),
				row.bankAccountId
					? or(
							eq(forecastOneOff.bankAccountId, row.bankAccountId),
							isNull(forecastOneOff.bankAccountId),
						)
					: isNull(forecastOneOff.bankAccountId),
			),
		);
	const match = candidates.find(
		(oneOff) =>
			Math.sign(oneOff.amount) === Math.sign(row.amount) &&
			Math.abs(Math.abs(oneOff.amount) - Math.abs(row.amount)) <=
				Math.abs(oneOff.amount) * MATCH_AMOUNT_TOLERANCE,
	);
	if (!match) return;
	await tx
		.update(forecastOneOff)
		.set({ status: "done", matchedTransactionId: row.id, updatedAt: new Date() })
		.where(inArray(forecastOneOff.id, [match.id]));
}
