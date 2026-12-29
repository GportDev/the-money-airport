import { and, asc, eq, isNotNull, lt } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { transaction } from "../db/schema/transaction";
import { monthFromIndex, monthIndex } from "../forecast/installments";
import { splitPartTotals } from "../transactions/split-totals";
import type { InstallmentPlanDto } from "./installments.types";
import {
	type OpenParcela,
	openParcelas,
	type PostedParcela,
	type StatementCycle,
} from "./parcela-schedule";

/**
 * A card's purchases the bank bills in parcelas, with parcelas still to come.
 * CONVENTION-DEVIATION: a plain query function, like `installmentPlans`, so the projection can
 * read them without importing the installments module.
 */
export async function cardParcelas(
	db: PostgresJsDatabase,
	userId: string,
	bankAccountId: string,
	cycle: StatementCycle,
) {
	return openParcelas(await postedParcelas(db, userId, bankAccountId), cycle);
}

export function parcelaDto(newest: OpenParcela, bankAccountId: string): InstallmentPlanDto {
	const { transactionId, name, count, number, amount, isoCurrencyCode, closeMonth } = newest;
	const closeIndex = monthIndex(closeMonth);
	return {
		transactionId,
		bankAccountId,
		name,
		count,
		number,
		firstMonth: monthFromIndex(closeIndex - number + 1),
		lastMonth: monthFromIndex(closeIndex + count - number),
		installmentAmount: amount,
		total: amount * count,
		left: amount * (count - number),
		isoCurrencyCode,
	};
}

async function postedParcelas(
	db: PostgresJsDatabase,
	userId: string,
	bankAccountId: string,
): Promise<PostedParcela[]> {
	const rows = await db
		.select()
		.from(transaction)
		.where(
			and(
				eq(transaction.userId, userId),
				eq(transaction.bankAccountId, bankAccountId),
				isNotNull(transaction.parcelaNumber),
				lt(transaction.amount, 0),
			),
		)
		.orderBy(asc(transaction.date), asc(transaction.id));
	const splitTotals = await splitPartTotals(
		db,
		userId,
		rows.map((row) => row.id),
	);
	return rows.flatMap((row) =>
		row.parcelaNumber === null || row.parcelaCount === null
			? []
			: [
					{
						transactionId: row.id,
						name: row.merchantName ?? row.name,
						isoCurrencyCode: row.isoCurrencyCode,
						date: row.date,
						number: row.parcelaNumber,
						count: row.parcelaCount,
						purchasedOn: row.parcelaPurchasedOn,
						amount: Math.abs(row.amount + (splitTotals.get(row.id) ?? 0)),
					},
				],
	);
}
