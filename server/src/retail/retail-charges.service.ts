import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { eq, inArray } from "drizzle-orm";
import { retailCharge } from "../db/schema/retail-charge";
import { type ChargeContext, ChargeContextService, withShares } from "./charge-context.service";
import { refundedPart, statusOf } from "./charge-status";
import { ItemCategoriesService } from "./item-categories.service";
import { PurchasePartsService } from "./purchase-parts.service";
import { RefundLinksService } from "./refund-links.service";
import type { ApplyInput } from "./retail.schemas";

/** Applies and undoes charges: the User's clicks, and the ones certain enough to need none. */
@Injectable()
export class RetailChargesService {
	private readonly logger = new Logger(RetailChargesService.name);

	constructor(
		private readonly contexts: ChargeContextService,
		private readonly purchases: PurchasePartsService,
		private readonly refunds: RefundLinksService,
		private readonly itemCategories: ItemCategoriesService,
		private readonly config: ConfigService,
	) {}

	/** The User's Apply. Refunds that waited for this purchase are linked with it. */
	async applyByHand(userId: string, chargeId: string, input: ApplyInput) {
		await this.apply(userId, chargeId, input);
		await this.linkReadyRefunds(userId);
	}

	private async apply(userId: string, chargeId: string, input: ApplyInput) {
		const context = await this.owned(userId, chargeId);
		if (context.charge.method === "store_credit") {
			throw new BadRequestException("No bank Transaction exists for store credit");
		}
		if (context.charge.state === "applied" && context.transaction) {
			throw new BadRequestException("This charge is already applied");
		}
		const transactionId = this.pickTransaction(context, input.transactionId);
		if (context.charge.kind === "refund") {
			const part = pickPart(context, input.partId);
			await this.refunds.link(userId, context, { transactionId, part, replace: input.replace });
			return;
		}
		const items = pickItems(context, input.itemIds);
		if (items.some(({ item, share }) => share > 0 && !item.categoryId)) {
			throw new BadRequestException("Pick a Category for every item first");
		}
		await this.purchases.apply(userId, context, { transactionId, items, replace: input.replace });
	}

	async undo(userId: string, chargeId: string) {
		const context = await this.owned(userId, chargeId);
		if (context.charge.state !== "applied" || !context.transaction) {
			throw new BadRequestException("This charge is not applied");
		}
		await (context.charge.kind === "refund"
			? this.refunds.undo(userId, context)
			: this.purchases.undo(userId, context));
	}

	/** Applies every open charge that is ready. Undone ones stay as the User left them. */
	async applyAll(userId: string) {
		const applied = [
			...(await this.applyReady(userId, "charge")),
			...(await this.applyReady(userId, "refund")),
		];
		const open = await this.contexts.load(userId, await this.unapplied(userId));
		const left = open.filter((context) => statusOf(context).status === "review").length;
		return { applied: applied.length, left };
	}

	/** After orders or Transactions arrive. Returns the charges that applied on their own. */
	async applyCertain(userId: string) {
		const purchases = this.isAutomatic() ? await this.applyReady(userId, "charge") : [];
		return [...purchases, ...(await this.linkReadyRefunds(userId))];
	}

	/** Saves the User's Category for an item, then regroups the purchase it was applied to. */
	async correctItem(userId: string, itemId: string, categoryId: string) {
		await this.itemCategories.correct(userId, itemId, categoryId);
		const applied = await this.contexts.charges(userId, eq(retailCharge.state, "applied"));
		for (const context of await this.contexts.load(userId, applied)) {
			const holdsItem = context.items?.some(({ item }) => item.id === itemId);
			if (holdsItem && context.charge.kind === "charge") {
				await this.purchases.recalculate(userId, context);
			}
		}
	}

	/** Off until the User has judged AI's answers on their own products (CAP-113). */
	private isAutomatic() {
		return this.config.get<string>("RETAIL_AUTO_APPLY") === "1";
	}

	private linkReadyRefunds(userId: string) {
		return this.applyReady(userId, "refund");
	}

	private async applyReady(userId: string, kind: "charge" | "refund") {
		const charges = (await this.unapplied(userId)).filter(
			(row) => row.kind === kind && row.state === "open",
		);
		const applied: string[] = [];
		for (const context of await this.contexts.load(userId, charges)) {
			if (statusOf(context).reason === "ready" && (await this.applyOne(userId, context))) {
				applied.push(context.charge.id);
			}
		}
		return applied;
	}

	/** One charge that cannot be applied stays in review and does not stop the others. */
	private async applyOne(userId: string, context: ChargeContext) {
		try {
			await this.apply(userId, context.charge.id, { replace: false });
			return true;
		} catch (error) {
			this.logger.warn(
				`Charge ${context.charge.id} was not applied: ${error instanceof Error ? error.name : "unknown error"}`,
			);
			return false;
		}
	}

	private unapplied(userId: string) {
		return this.contexts.charges(userId, inArray(retailCharge.state, ["open", "undone"]));
	}

	private async owned(userId: string, chargeId: string) {
		const charges = await this.contexts.charges(userId, eq(retailCharge.id, chargeId));
		const [context] = await this.contexts.load(userId, charges);
		if (!context) {
			throw new NotFoundException("Charge not found");
		}
		return context;
	}

	private pickTransaction(context: ChargeContext, picked: string | undefined) {
		const matched = context.transaction?.parent.id;
		if (picked && picked !== matched && !context.candidateIds.includes(picked)) {
			throw new NotFoundException("Transaction not found among the ones that fit this charge");
		}
		const id = picked ?? matched;
		if (!id) {
			throw new BadRequestException("Pick the Transaction first");
		}
		return id;
	}
}

function pickItems(context: ChargeContext, itemIds: string[] | undefined) {
	if (!itemIds) {
		if (!context.items) {
			throw new BadRequestException("Pick the items this charge paid for");
		}
		return context.items;
	}
	const items = context.orders
		.flatMap((order) => order.items)
		.filter((item) => itemIds.includes(item.id));
	if (items.length !== new Set(itemIds).size) {
		throw new NotFoundException("Item not found");
	}
	return withShares(items, context.charge.amount);
}

function pickPart(context: ChargeContext, partId: string | undefined) {
	if (!partId) {
		const part = refundedPart(context);
		if (!part) {
			throw new BadRequestException("Pick the part this refund pays back");
		}
		return part;
	}
	const picked = context.purchaseParts.find(({ row }) => row.id === partId);
	if (!picked) {
		throw new NotFoundException("Part not found");
	}
	return picked.row;
}
