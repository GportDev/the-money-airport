import { and, asc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { transaction } from "../db/schema/transaction";
import { countedCategoryId } from "../transactions/counted-category";
import { addDays } from "./dates";

export type CashAccount = { id: string; rate: number };

/** One posted or pending Transaction on Operating cash, split parts folded into it, in Base. */
export type ActualLine = {
	transactionId: string;
	date: string;
	name: string;
	amount: number;
	bankAccountId: string;
	isPending: boolean;
	categoryId: string;
};

type Row = ActualLine & { native: number; currency: string; isTransfer: boolean };

/** Plaid pairs Transfer sides that post up to this many days apart. */
const PAIR_WINDOW_DAYS = 3;

/**
 * Operating cash Transactions dated `from` through `through`, oldest first. A Transfer between
 * two Operating cash accounts nets to zero, so both of its sides are left out.
 */
export async function actualLines(
	db: PostgresJsDatabase,
	userId: string,
	accounts: CashAccount[],
	from: string,
	through: string,
): Promise<ActualLine[]> {
	if (accounts.length === 0 || from > through) return [];
	const rows = await rowsBetween(
		db,
		userId,
		accounts,
		addDays(from, -PAIR_WINDOW_DAYS - 1),
		addDays(through, PAIR_WINDOW_DAYS),
	);
	const internal = internalTransferIds(rows);
	return rows
		.filter((row) => row.date >= from && row.date <= through && !internal.has(row.transactionId))
		.map(({ native: _native, currency: _currency, isTransfer: _isTransfer, ...line }) => line);
}

/** Net Base cents that moved Operating cash after `after` through `through`. */
export async function netBetween(
	db: PostgresJsDatabase,
	userId: string,
	accounts: CashAccount[],
	after: string,
	through: string,
) {
	if (accounts.length === 0 || after >= through) return 0;
	const sums = await db
		.select({
			bankAccountId: transaction.bankAccountId,
			total: sql<string>`coalesce(sum(${transaction.amount}), 0)`,
		})
		.from(transaction)
		.where(
			and(
				eq(transaction.userId, userId),
				inArray(
					transaction.bankAccountId,
					accounts.map((account) => account.id),
				),
				gt(transaction.date, after),
				lte(transaction.date, through),
			),
		)
		.groupBy(transaction.bankAccountId);
	const rates = new Map(accounts.map((account) => [account.id, account.rate]));
	return sums.reduce(
		(sum, row) => sum + Math.round(Number(row.total) * (rates.get(row.bankAccountId ?? "") ?? 0)),
		0,
	);
}

async function rowsBetween(
	db: PostgresJsDatabase,
	userId: string,
	accounts: CashAccount[],
	after: string,
	through: string,
): Promise<Row[]> {
	const rates = new Map(accounts.map((account) => [account.id, account.rate]));
	const found = await db
		.select({
			id: transaction.id,
			parentId: transaction.splitParentId,
			date: transaction.date,
			name: transaction.name,
			amount: transaction.amount,
			currency: transaction.isoCurrencyCode,
			bankAccountId: transaction.bankAccountId,
			pending: transaction.pending,
			categoryId: countedCategoryId,
			isTransfer: sql<boolean>`${transaction.tags} && array['transfer','savings_transfer']::text[]`,
		})
		.from(transaction)
		.where(
			and(
				eq(transaction.userId, userId),
				inArray(transaction.bankAccountId, [...rates.keys()]),
				gt(transaction.date, after),
				lte(transaction.date, through),
			),
		)
		.orderBy(asc(transaction.date), asc(transaction.createdAt), asc(transaction.id));
	const parents = new Map<string, Row>();
	for (const row of found.filter((entry) => entry.parentId === null)) {
		parents.set(row.id, {
			transactionId: row.id,
			date: row.date,
			name: row.name,
			amount: 0,
			native: row.amount,
			currency: row.currency,
			bankAccountId: row.bankAccountId ?? "",
			isPending: row.pending,
			categoryId: row.categoryId,
			isTransfer: row.isTransfer,
		});
	}
	for (const part of found.filter((entry) => entry.parentId !== null)) {
		const parent = parents.get(part.parentId ?? "");
		if (parent) parent.native += part.amount;
	}
	const lines = [...parents.values()];
	for (const line of lines) {
		line.amount = Math.round(line.native * (rates.get(line.bankAccountId) ?? 0));
	}
	return lines;
}

/** Both sides of each Transfer whose two sides sit on Operating cash. */
function internalTransferIds(rows: Row[]) {
	const used = new Set<string>();
	const transfers = rows.filter((row) => row.isTransfer);
	for (const out of transfers.filter((row) => row.native < 0)) {
		const match = transfers.find(
			(other) =>
				!used.has(other.transactionId) &&
				other.native === -out.native &&
				other.currency === out.currency &&
				other.bankAccountId !== out.bankAccountId &&
				daysApart(other.date, out.date) <= PAIR_WINDOW_DAYS,
		);
		if (match) {
			used.add(out.transactionId);
			used.add(match.transactionId);
		}
	}
	return used;
}

function daysApart(a: string, b: string) {
	return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
}
