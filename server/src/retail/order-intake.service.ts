import { Inject, Injectable } from "@nestjs/common";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { retailCharge } from "../db/schema/retail-charge";
import { retailChargeItem } from "../db/schema/retail-charge-item";
import { retailOrder } from "../db/schema/retail-order";
import { retailOrderItem } from "../db/schema/retail-order-item";
import type { Tx } from "./charge-locks";
import type { OrderBatch } from "./retail.schemas";

type OrderInput = OrderBatch["orders"][number];

/** Saves a batch from a store account, whole or not at all. Sending it again updates it. */
@Injectable()
export class OrderIntakeService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	/** Returns the ids of the orders saved. */
	async save(userId: string, accountId: string, batch: OrderBatch) {
		return this.db.transaction(async (tx) => {
			const ids: string[] = [];
			for (const order of batch.orders) {
				ids.push(await saveOrder(tx, userId, accountId, order));
			}
			await saveCharges(tx, userId, accountId, batch);
			return ids;
		});
	}
}

async function saveOrder(tx: Tx, userId: string, accountId: string, input: OrderInput) {
	const { items, ...values } = input;
	const [order] = await tx
		.insert(retailOrder)
		.values({ ...values, userId, accountId })
		.onConflictDoUpdate({
			target: [retailOrder.accountId, retailOrder.orderNumber],
			set: { ...values, updatedAt: new Date() },
		})
		.returning({ id: retailOrder.id });
	if (!order) {
		throw new Error("The order was not saved");
	}
	await removeMissingItems(tx, order.id, items);
	if (items.length > 0) {
		await tx
			.insert(retailOrderItem)
			.values(
				items.map(({ key, ...item }, position) => ({
					...item,
					itemKey: key,
					position,
					userId,
					orderId: order.id,
				})),
			)
			.onConflictDoUpdate({
				target: [retailOrderItem.orderId, retailOrderItem.itemKey],
				set: incoming(
					"position",
					"product_id",
					"title",
					"department",
					"quantity",
					"price",
					"tax",
					"shipment",
				),
			});
	}
	return order.id;
}

/** An item an applied charge paid for stays, so the parts keep adding up. */
async function removeMissingItems(tx: Tx, orderId: string, items: OrderInput["items"]) {
	const used = tx.select({ id: retailChargeItem.itemId }).from(retailChargeItem);
	await tx.delete(retailOrderItem).where(
		and(
			eq(retailOrderItem.orderId, orderId),
			notInArray(retailOrderItem.id, used),
			items.length === 0
				? undefined
				: notInArray(
						retailOrderItem.itemKey,
						items.map((item) => item.key),
					),
		),
	);
}

/**
 * Open and undone charges follow the store. Applied ones do not change. A refund keeps the first
 * date it was seen with, as some stores do not date them, and "unknown" never erases items the
 * User picked.
 */
async function saveCharges(tx: Tx, userId: string, accountId: string, batch: OrderBatch) {
	if (batch.charges.length === 0) {
		return;
	}
	const currencyOf = new Map(batch.orders.map((order) => [order.orderNumber, order.currency]));
	const keepsItems = sql`excluded.covers = 'unknown'`;
	await tx
		.insert(retailCharge)
		.values(
			batch.charges.map(({ key, ...charge }) => ({
				...charge,
				chargeKey: key,
				currency: charge.orderNumbers.flatMap((number) => currencyOf.get(number) ?? [])[0] ?? "USD",
				userId,
				accountId,
			})),
		)
		.onConflictDoUpdate({
			target: [retailCharge.accountId, retailCharge.chargeKey],
			set: {
				...incoming("method", "amount", "currency", "card_last4", "order_numbers"),
				chargedOn: sql`case when ${retailCharge.kind} = 'refund' then ${retailCharge.chargedOn} else excluded.charged_on end`,
				covers: sql`case when ${keepsItems} then ${retailCharge.covers} else excluded.covers end`,
				itemKeys: sql`case when ${keepsItems} then ${retailCharge.itemKeys} else excluded.item_keys end`,
				updatedAt: new Date(),
			},
			setWhere: inArray(retailCharge.state, ["open", "undone"]),
		});
}

/** `{ camelCase: excluded.snake_case }` for an upsert that takes the new values. */
function incoming(...columns: string[]) {
	return Object.fromEntries(
		columns.map((column) => [
			column.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase()),
			sql.raw(`excluded.${column}`),
		]),
	);
}
