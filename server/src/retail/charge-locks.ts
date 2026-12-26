import { BadRequestException, NotFoundException } from "@nestjs/common";
import { and, eq, ne } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { retailCharge } from "../db/schema/retail-charge";
import { transaction } from "../db/schema/transaction";

export type Tx = Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

/** Two requests can reach the same charge: only the first one gets past this lock. */
export async function lockCharge(tx: Tx, userId: string, id: string, target: "applied" | "undone") {
	const [row] = await tx
		.select({ state: retailCharge.state })
		.from(retailCharge)
		.where(and(eq(retailCharge.userId, userId), eq(retailCharge.id, id)))
		.for("update");
	if (!row) {
		throw new NotFoundException("Charge not found");
	}
	if (target === "applied" && row.state === "applied") {
		throw new BadRequestException("This charge is already applied");
	}
	if (target === "undone" && row.state !== "applied") {
		throw new BadRequestException("This charge is not applied");
	}
}

export async function lockTransaction(tx: Tx, userId: string, id: string) {
	const [parent] = await tx
		.select()
		.from(transaction)
		.where(and(eq(transaction.userId, userId), eq(transaction.id, id)))
		.for("update");
	if (!parent) {
		throw new NotFoundException("Transaction not found");
	}
	const children = await tx
		.select()
		.from(transaction)
		.where(and(eq(transaction.userId, userId), eq(transaction.splitParentId, parent.id)))
		.orderBy(transaction.createdAt);
	return { parent, children };
}

export async function assertUnclaimed(tx: Tx, userId: string, chargeId: string, id: string) {
	const [other] = await tx
		.select({ id: retailCharge.id })
		.from(retailCharge)
		.where(
			and(
				eq(retailCharge.userId, userId),
				eq(retailCharge.transactionId, id),
				eq(retailCharge.state, "applied"),
				ne(retailCharge.id, chargeId),
			),
		)
		.limit(1);
	if (other) {
		throw new BadRequestException("Another store charge already uses this Transaction");
	}
}
