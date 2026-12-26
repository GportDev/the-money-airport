import { Inject, Injectable } from "@nestjs/common";
import { and, arrayOverlaps, asc, eq, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { bankAccount } from "../db/schema/bank-account";
import { retailAccount } from "../db/schema/retail-account";
import { retailCharge } from "../db/schema/retail-charge";
import { retailChargeItem } from "../db/schema/retail-charge-item";
import { retailOrder } from "../db/schema/retail-order";
import { retailOrderItem } from "../db/schema/retail-order-item";
import { transaction } from "../db/schema/transaction";
import { addDays } from "../forecast/dates";
import { itemsBehind } from "./charge-items";
import { sharesOf } from "./charge-shares";
import { groupBy } from "./group-by";
import { type RetailStore, STORE_PATTERNS } from "./stores";

const DAYS_BEFORE = 1;
const DAYS_AFTER = { charge: 5, refund: 10 };
/** A longer list is noise in the picker. */
const MAX_CANDIDATES = 10;

export type ChargeRow = typeof retailCharge.$inferSelect;
export type AccountRow = typeof retailAccount.$inferSelect;
export type ItemRow = typeof retailOrderItem.$inferSelect;
export type OrderWithItems = typeof retailOrder.$inferSelect & { items: ItemRow[] };
export type TransactionRow = typeof transaction.$inferSelect;

type Candidate = {
	id: string;
	store: RetailStore;
	date: string;
	currency: string;
	total: number;
	mask: string | null;
	hasOwner: boolean;
};

export type ChargeContext = {
	charge: ChargeRow;
	account: AccountRow;
	orders: OrderWithItems[];
	/** Items with their share of the charge. Null while the store's data does not settle which. */
	items: { item: ItemRow; share: number }[] | null;
	transaction: { parent: TransactionRow; children: TransactionRow[] } | null;
	/** Ids of Transactions that fit a charge that has none yet. */
	candidateIds: string[];
	/** For a refund: the parts of the applied purchase, with the items each one holds. */
	purchaseParts: { row: TransactionRow; itemIds: string[] }[];
};

/** Loads what a decision about charges needs: orders, items, Transactions, and what fits. */
@Injectable()
export class ChargeContextService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	charges(userId: string, ...where: (SQL | undefined)[]) {
		return this.db
			.select()
			.from(retailCharge)
			.where(and(eq(retailCharge.userId, userId), ...where))
			.orderBy(asc(retailCharge.chargedOn), asc(retailCharge.createdAt), asc(retailCharge.id));
	}

	/** Every charge that names one of these orders. */
	chargesOf(userId: string, orders: { accountId: string; orderNumber: string }[]) {
		if (orders.length === 0) {
			return Promise.resolve([]);
		}
		const numbersByAccount = groupBy(orders, (order) => order.accountId);
		const matches = [...numbersByAccount].map(([accountId, rows]) =>
			and(
				eq(retailCharge.accountId, accountId),
				arrayOverlaps(
					retailCharge.orderNumbers,
					rows.map((row) => row.orderNumber),
				),
			),
		);
		return this.charges(userId, or(...matches));
	}

	async load(userId: string, charges: ChargeRow[]): Promise<ChargeContext[]> {
		if (charges.length === 0) {
			return [];
		}
		const [accounts, orders, shares, transactions, candidates] = await Promise.all([
			this.accounts(userId),
			this.ordersOf(userId, charges),
			this.sharesByCharge(userId, charges),
			this.transactionsOf(userId, charges),
			this.candidatesFor(userId, charges),
		]);
		const contexts = charges.flatMap((charge) => {
			const account = accounts.get(charge.accountId);
			if (!account) {
				return [];
			}
			const own = orders.filter(
				(order) =>
					order.accountId === charge.accountId && charge.orderNumbers.includes(order.orderNumber),
			);
			return {
				charge,
				account,
				orders: own,
				items: itemsOf(charge, own, shares.get(charge.id)),
				transaction: transactions.get(charge.transactionId ?? "") ?? null,
				candidateIds: fitting(charge, account.store as RetailStore, candidates),
				purchaseParts: [],
			};
		});
		return this.withPurchaseParts(userId, contexts);
	}

	private async accounts(userId: string) {
		const rows = await this.db.select().from(retailAccount).where(eq(retailAccount.userId, userId));
		return new Map(rows.map((row) => [row.id, row]));
	}

	private async ordersOf(userId: string, charges: ChargeRow[]): Promise<OrderWithItems[]> {
		const orders = await this.db
			.select()
			.from(retailOrder)
			.where(
				and(
					eq(retailOrder.userId, userId),
					inArray(retailOrder.accountId, [...new Set(charges.map((row) => row.accountId))]),
					inArray(retailOrder.orderNumber, [
						...new Set(charges.flatMap((row) => row.orderNumbers)),
					]),
				),
			);
		return this.withItems(userId, orders);
	}

	async withItems(userId: string, orders: (typeof retailOrder.$inferSelect)[]) {
		const items =
			orders.length === 0
				? []
				: await this.db
						.select()
						.from(retailOrderItem)
						.where(
							and(
								eq(retailOrderItem.userId, userId),
								inArray(
									retailOrderItem.orderId,
									orders.map((order) => order.id),
								),
							),
						)
						.orderBy(asc(retailOrderItem.position));
		const byOrder = groupBy(items, (item) => item.orderId);
		return orders.map((order) => ({ ...order, items: byOrder.get(order.id) ?? [] }));
	}

	/** Which part holds each item of an applied charge. */
	async partIdsOf(userId: string, chargeId: string) {
		const rows = await this.db
			.select({ itemId: retailChargeItem.itemId, partId: retailChargeItem.partId })
			.from(retailChargeItem)
			.where(and(eq(retailChargeItem.userId, userId), eq(retailChargeItem.chargeId, chargeId)));
		return new Map(rows.map((row) => [row.itemId, row.partId]));
	}

	private async sharesByCharge(userId: string, charges: ChargeRow[]) {
		const rows = await this.db
			.select()
			.from(retailChargeItem)
			.where(
				and(
					eq(retailChargeItem.userId, userId),
					inArray(
						retailChargeItem.chargeId,
						charges.map((row) => row.id),
					),
				),
			);
		return groupBy(rows, (row) => row.chargeId);
	}

	private async transactionsOf(userId: string, charges: ChargeRow[]) {
		const ids = charges.flatMap((row) => row.transactionId ?? []);
		if (ids.length === 0) {
			return new Map<string, NonNullable<ChargeContext["transaction"]>>();
		}
		const rows = await this.db
			.select()
			.from(transaction)
			.where(
				and(
					eq(transaction.userId, userId),
					or(inArray(transaction.id, ids), inArray(transaction.splitParentId, ids)),
				),
			)
			.orderBy(asc(transaction.createdAt), asc(transaction.id));
		return new Map(
			rows
				.filter((row) => ids.includes(row.id))
				.map((parent) => [
					parent.id,
					{ parent, children: rows.filter((row) => row.splitParentId === parent.id) },
				]),
		);
	}

	/** Posted store Transactions near these charges, each split counted at its full amount. */
	private async candidatesFor(userId: string, charges: ChargeRow[]): Promise<Candidate[]> {
		const open = charges.filter((row) => row.method === "card" && row.state !== "applied");
		if (open.length === 0) {
			return [];
		}
		const dates = open.map((row) => row.chargedOn).sort();
		const store = storeOfTransaction();
		const rows = await this.db
			.select({
				id: transaction.id,
				store: sql<RetailStore>`${store}`,
				date: transaction.date,
				currency: transaction.isoCurrencyCode,
				total: sql<number>`(${transaction.amount} + coalesce((select sum(part.amount) from ${transaction} as part where part.split_parent_id = ${transaction.id}), 0))::int`,
				mask: bankAccount.mask,
				hasOwner: sql<boolean>`exists (select 1 from ${retailCharge} where ${retailCharge.transactionId} = ${transaction.id} and ${retailCharge.state} <> 'open')`,
			})
			.from(transaction)
			.leftJoin(bankAccount, eq(transaction.bankAccountId, bankAccount.id))
			.where(
				and(
					eq(transaction.userId, userId),
					eq(transaction.pending, false),
					isNull(transaction.splitParentId),
					isNull(transaction.linkedTransferId),
					sql`not (${transaction.tags} && array['transfer', 'savings_transfer']::text[])`,
					sql`${transaction.date} between ${addDays(dates[0] ?? "", -DAYS_BEFORE)}::date and ${addDays(dates.at(-1) ?? "", DAYS_AFTER.refund)}::date`,
					sql`${store} is not null`,
				),
			)
			.orderBy(asc(transaction.date), asc(transaction.id));
		return rows;
	}

	/** A refund goes to a part of the purchase, so it needs the applied charges of its orders. */
	private async withPurchaseParts(userId: string, contexts: ChargeContext[]) {
		const refunds = contexts.filter((context) => context.charge.kind === "refund");
		if (refunds.length === 0) {
			return contexts;
		}
		const purchases = (
			await this.chargesOf(
				userId,
				refunds.flatMap((context) => context.orders),
			)
		).filter((row) => row.kind === "charge" && row.state === "applied" && row.transactionId);
		if (purchases.length === 0) {
			return contexts;
		}
		const [shares, transactions] = await Promise.all([
			this.sharesByCharge(userId, purchases),
			this.transactionsOf(userId, purchases),
		]);
		return contexts.map((context) => {
			const { charge } = context;
			if (charge.kind !== "refund") {
				return context;
			}
			const own = purchases.filter(
				(row) =>
					row.accountId === charge.accountId &&
					row.orderNumbers.some((number) => charge.orderNumbers.includes(number)),
			);
			const purchaseParts = own.flatMap((row) => {
				const found = transactions.get(row.transactionId ?? "");
				const held = shares.get(row.id) ?? [];
				return [found?.parent, ...(found?.children ?? [])].flatMap((part) =>
					part
						? {
								row: part,
								itemIds: held
									.filter((share) => share.partId === part.id)
									.map((share) => share.itemId),
							}
						: [],
				);
			});
			return { ...context, purchaseParts };
		});
	}
}

/** The items a charge covers. Once applied, the saved shares are the answer. */
function itemsOf(
	charge: ChargeRow,
	orders: OrderWithItems[],
	saved: { itemId: string; amount: number }[] | undefined,
) {
	const byId = new Map(orders.flatMap((order) => order.items).map((item) => [item.id, item]));
	if (saved) {
		return saved.flatMap(({ itemId, amount }) => {
			const item = byId.get(itemId);
			return item ? [{ item, share: amount }] : [];
		});
	}
	const behind = itemsBehind(charge, orders);
	return (
		behind &&
		withShares(
			behind.flatMap((item) => byId.get(item.id) ?? []),
			charge.amount,
		)
	);
}

export function withShares(items: ItemRow[], amount: number) {
	const shares = sharesOf(items, amount);
	return items.map((item) => ({ item, share: shares.get(item.id) ?? 0 }));
}

/** Transactions with the charge's store, amount, currency, dates, and card. */
function fitting(charge: ChargeRow, store: RetailStore, candidates: Candidate[]) {
	if (charge.transactionId || charge.method !== "card") {
		return [];
	}
	const isRefund = charge.kind === "refund";
	const total = isRefund ? charge.amount : -charge.amount;
	const from = addDays(charge.chargedOn, -DAYS_BEFORE);
	const to = addDays(charge.chargedOn, isRefund ? DAYS_AFTER.refund : DAYS_AFTER.charge);
	return candidates
		.filter(
			(row) =>
				!row.hasOwner &&
				row.store === store &&
				row.total === total &&
				row.currency === charge.currency &&
				row.date >= from &&
				row.date <= to &&
				(!row.mask || !charge.cardLast4 || row.mask === charge.cardLast4),
		)
		.slice(0, MAX_CANDIDATES)
		.map((row) => row.id);
}

/** Which store a Transaction is from, by its merchant or name, or null. */
function storeOfTransaction() {
	const text = sql`concat_ws(' ', ${transaction.merchantName}, ${transaction.name})`;
	const cases = STORE_PATTERNS.map(
		([store, pattern]) => sql`when ${text} ~* ${pattern} then ${store}`,
	);
	return sql`case ${sql.join(cases, sql` `)} end`;
}
