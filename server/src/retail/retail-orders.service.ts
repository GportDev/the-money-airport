import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { CategoriesService, type CategoryDto } from "../categories/categories.service";
import { DATABASE } from "../db/db.module";
import { retailAccount } from "../db/schema/retail-account";
import { retailCharge } from "../db/schema/retail-charge";
import { retailOrder } from "../db/schema/retail-order";
import { decodeCursor, encodeCursor } from "../transactions/date-cursor";
import { TransactionsService } from "../transactions/transactions.service";
import {
	type ChargeContext,
	ChargeContextService,
	type ItemRow,
	type OrderWithItems,
} from "./charge-context.service";
import { statusOf } from "./charge-status";
import type {
	CategorySource,
	RetailItemDto,
	RetailOrderDetail,
	RetailOrderListItem,
	TransactionPurchase,
} from "./retail.types";
import { orderStatus, toChargeDetail, toChargeSummary } from "./retail-order-dto";
import type { RetailStore } from "./stores";

const TITLES_SHOWN = 3;

type OrderFilters = { cursor?: string; limit: number; accountId?: string };
type Account = typeof retailAccount.$inferSelect;
type LoadedOrder = { order: OrderWithItems; account: Account; contexts: ChargeContext[] };

/** What the Retail Sync tab, the order drawer, and the Transaction drawer read. */
@Injectable()
export class RetailOrdersService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly contexts: ChargeContextService,
		private readonly categories: CategoriesService,
		private readonly transactions: TransactionsService,
	) {}

	async list(userId: string, filters: OrderFilters) {
		const key = filters.cursor ? decodeCursor(filters.cursor) : null;
		const rows = await this.db
			.select({ order: retailOrder, account: retailAccount })
			.from(retailOrder)
			.innerJoin(retailAccount, eq(retailOrder.accountId, retailAccount.id))
			.where(
				and(
					eq(retailOrder.userId, userId),
					filters.accountId ? eq(retailOrder.accountId, filters.accountId) : undefined,
					key
						? sql`(${retailOrder.orderedOn}, ${retailOrder.id}) < (${key.date}::date, ${key.id}::uuid)`
						: undefined,
				),
			)
			.orderBy(desc(retailOrder.orderedOn), desc(retailOrder.id))
			.limit(filters.limit + 1);
		const page = rows.slice(0, filters.limit);
		const loaded = await this.load(userId, page);
		const last = page.at(-1)?.order;
		return {
			data: loaded.map(toListItem),
			meta: {
				nextCursor:
					rows.length > filters.limit && last ? encodeCursor(last.orderedOn, last.id) : null,
				limit: filters.limit,
			},
		};
	}

	async get(userId: string, id: string): Promise<RetailOrderDetail> {
		const [loaded] = await this.loadByIds(userId, [id]);
		if (!loaded) {
			throw new NotFoundException("Order not found");
		}
		const { order, contexts } = loaded;
		const { byId } = await this.categories.lookup(userId);
		const transactionIds = contexts.flatMap((context) => [
			...(context.transaction ? [context.transaction.parent.id] : []),
			...context.candidateIds,
		]);
		const items = await this.transactions.itemsByIds(userId, transactionIds);
		const transactions = new Map(items.map((item) => [item.id, item]));
		return {
			...toListItem(loaded),
			orderNumber: order.orderNumber,
			url: order.url,
			tax: order.tax,
			shipping: order.shipping,
			paidOtherwise: order.paidOtherwise,
			items: order.items.map((item) => toItem(item, byId)),
			charges: contexts.map((context) => toChargeDetail(context, { transactions, byId })),
		};
	}

	/** How many of these orders have something waiting for the User. */
	async countInReview(userId: string, ids: string[]) {
		const loaded = await this.loadByIds(userId, ids);
		return loaded.filter(({ contexts }) =>
			contexts.some((context) => statusOf(context).status === "review"),
		).length;
	}

	/** The store orders behind a Transaction, or null when Retail Sync did not set it. */
	async purchaseOf(userId: string, transactionId: string): Promise<TransactionPurchase | null> {
		const row = await this.transactions.owned(userId, transactionId);
		const charges = await this.contexts.charges(
			userId,
			eq(retailCharge.transactionId, row.splitParentId ?? row.id),
			eq(retailCharge.state, "applied"),
			eq(retailCharge.kind, "charge"),
		);
		const [context] = await this.contexts.load(userId, charges);
		if (!context?.transaction || !context.items) {
			return null;
		}
		const { byId } = await this.categories.lookup(userId);
		const partIds = await this.contexts.partIdsOf(userId, context.charge.id);
		const { parent, children } = context.transaction;
		const itemsIn = (partId: string | null) =>
			(context.items ?? [])
				.filter(({ item }) => (partIds.get(item.id) ?? null) === partId)
				.map(({ item, share }) => ({
					id: item.id,
					title: item.title,
					quantity: item.quantity,
					amount: share,
				}));
		const parts = [parent, ...children].map((part) => ({
			id: part.id,
			amount: part.amount,
			category: categoryOf(byId, part.categoryId),
			items: itemsIn(part.id),
		}));
		return {
			store: context.account.store as RetailStore,
			orders: context.orders.map(({ id, url, orderedOn }) => ({ id, url, orderedOn })),
			parts,
			looseItems: itemsIn(null),
		};
	}

	private async loadByIds(userId: string, ids: string[]) {
		if (ids.length === 0) {
			return [];
		}
		const rows = await this.db
			.select({ order: retailOrder, account: retailAccount })
			.from(retailOrder)
			.innerJoin(retailAccount, eq(retailOrder.accountId, retailAccount.id))
			.where(and(eq(retailOrder.userId, userId), inArray(retailOrder.id, ids)));
		return this.load(userId, rows);
	}

	private async load(
		userId: string,
		rows: { order: typeof retailOrder.$inferSelect; account: Account }[],
	): Promise<LoadedOrder[]> {
		const orders = await this.contexts.withItems(
			userId,
			rows.map((row) => row.order),
		);
		const contexts = await this.contexts.load(
			userId,
			await this.contexts.chargesOf(userId, orders),
		);
		const accounts = new Map(rows.map((row) => [row.account.id, row.account]));
		return orders.flatMap((order) => {
			const account = accounts.get(order.accountId);
			const own = contexts.filter((context) => context.orders.some((row) => row.id === order.id));
			return account ? [{ order, account, contexts: own }] : [];
		});
	}
}

function toListItem({ order, account, contexts }: LoadedOrder): RetailOrderListItem {
	return {
		id: order.id,
		account: { id: account.id, store: account.store as RetailStore, label: account.label },
		orderedOn: order.orderedOn,
		currency: order.currency,
		total: order.total,
		itemCount: order.items.length,
		titles: order.items.slice(0, TITLES_SHOWN).map((item) => item.title),
		status: orderStatus(order, contexts),
		charges: contexts.map(toChargeSummary),
	};
}

function toItem(item: ItemRow, byId: Map<string, CategoryDto>): RetailItemDto {
	return {
		id: item.id,
		title: item.title,
		department: item.department,
		quantity: item.quantity,
		price: item.price,
		tax: item.tax,
		category: item.categoryId ? categoryOf(byId, item.categoryId) : null,
		categorySource: item.categoryId ? (item.categorySource as CategorySource | null) : null,
	};
}

function categoryOf(byId: Map<string, CategoryDto>, id: string) {
	const row = byId.get(id);
	return row ? { id: row.id, name: row.name, icon: row.icon, color: row.color } : null;
}
