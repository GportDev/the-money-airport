import { Injectable, Logger } from "@nestjs/common";
import { ChargeContextService } from "./charge-context.service";
import { ChargeMatchingService } from "./charge-matching.service";
import { ItemCategoriesService } from "./item-categories.service";
import { OrderIntakeService } from "./order-intake.service";
import type { OrderBatch } from "./retail.schemas";
import type { ReceiveResult } from "./retail.types";
import { RetailAccountsService } from "./retail-accounts.service";
import { RetailChargesService } from "./retail-charges.service";
import { RetailOrdersService } from "./retail-orders.service";

/** Runs the steps after orders or Transactions arrive: Categories, matching, applying. */
@Injectable()
export class RetailSyncService {
	private readonly logger = new Logger(RetailSyncService.name);

	constructor(
		private readonly accounts: RetailAccountsService,
		private readonly intake: OrderIntakeService,
		private readonly itemCategories: ItemCategoriesService,
		private readonly matching: ChargeMatchingService,
		private readonly charges: RetailChargesService,
		private readonly orders: RetailOrdersService,
		private readonly contexts: ChargeContextService,
	) {}

	/** Orders are saved first, so nothing after that can lose them. */
	async receive(userId: string, accountId: string, batch: OrderBatch): Promise<ReceiveResult> {
		await this.accounts.assertOwned(userId, accountId);
		const orderIds = await this.intake.save(userId, accountId, batch);
		await this.attempt("Item categories", () => this.itemCategories.fillIn(userId));
		const appliedIds = await this.settle(userId);
		const saved = await this.contexts.charges(userId);
		const numbers = new Set(batch.orders.map((order) => order.orderNumber));
		const appliedNumbers = saved
			.filter((charge) => appliedIds.includes(charge.id) && charge.accountId === accountId)
			.flatMap((charge) => charge.orderNumbers)
			.filter((number) => numbers.has(number));
		return {
			orders: orderIds.length,
			applied: new Set(appliedNumbers).size,
			review: await this.orders.countInReview(userId, orderIds),
		};
	}

	/** New Transactions can be the bank side of a waiting charge. Never fails its caller. */
	async afterTransactions(userId: string) {
		await this.settle(userId);
	}

	/** Matches first, because a Transaction added by hand does not start a match on its own. */
	async applyAll(userId: string) {
		await this.attempt("Matching", () => this.matching.match(userId));
		return this.charges.applyAll(userId);
	}

	private async settle(userId: string) {
		await this.attempt("Matching", () => this.matching.match(userId));
		return (await this.attempt("Applying", () => this.charges.applyCertain(userId))) ?? [];
	}

	private async attempt<T>(step: string, run: () => Promise<T>) {
		try {
			return await run();
		} catch (error) {
			// The query's text can hold item titles, so only the kind of error is logged.
			const reason = error instanceof Error ? error.name : "unknown error";
			this.logger.warn(`Retail Sync: ${step} failed: ${reason}`);
			return null;
		}
	}
}
