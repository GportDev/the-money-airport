import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { retailCharge } from "../db/schema/retail-charge";
import { retailChargeItem } from "../db/schema/retail-charge-item";
import { ChargeContextService } from "./charge-context.service";

/** Points each open charge at its Transaction, only when nothing else fits either of them. */
@Injectable()
export class ChargeMatchingService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly contexts: ChargeContextService,
	) {}

	async match(userId: string) {
		await this.reopenLost(userId);
		const open = await this.contexts.charges(
			userId,
			eq(retailCharge.state, "open"),
			eq(retailCharge.method, "card"),
		);
		// Every open match is worked out again: a new Transaction can make an old one uncertain.
		const contexts = await this.contexts.load(
			userId,
			open.map((charge) => ({ ...charge, transactionId: null })),
		);
		const claims = new Map<string, number>();
		for (const id of contexts.flatMap((context) => context.candidateIds)) {
			claims.set(id, (claims.get(id) ?? 0) + 1);
		}
		const matched = new Map(open.map((charge) => [charge.id, charge.transactionId]));
		for (const { charge, candidateIds } of contexts) {
			const [only, ...others] = candidateIds;
			const certain = only && others.length === 0 && claims.get(only) === 1 ? only : null;
			if (certain !== matched.get(charge.id)) {
				await this.db
					.update(retailCharge)
					.set({ transactionId: certain, updatedAt: new Date() })
					.where(
						and(
							eq(retailCharge.userId, userId),
							eq(retailCharge.id, charge.id),
							eq(retailCharge.state, "open"),
						),
					);
			}
		}
	}

	/** An applied charge whose Transaction was deleted can match again. */
	private async reopenLost(userId: string) {
		const lost = await this.db
			.update(retailCharge)
			.set({ state: "open", replaced: null, appliedParts: null, updatedAt: new Date() })
			.where(
				and(
					eq(retailCharge.userId, userId),
					eq(retailCharge.state, "applied"),
					isNull(retailCharge.transactionId),
				),
			)
			.returning({ id: retailCharge.id });
		for (const { id } of lost) {
			await this.db.delete(retailChargeItem).where(eq(retailChargeItem.chargeId, id));
		}
	}
}
