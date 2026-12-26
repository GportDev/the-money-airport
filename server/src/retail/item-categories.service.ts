import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { CategoriesService } from "../categories/categories.service";
import { DATABASE } from "../db/db.module";
import { retailAccount } from "../db/schema/retail-account";
import { retailOrder } from "../db/schema/retail-order";
import { retailOrderItem } from "../db/schema/retail-order-item";
import { retailProductCategory } from "../db/schema/retail-product-category";
import { categoryForDepartment } from "./departments";
import { groupBy } from "./group-by";
import { ITEM_CATEGORIZER, type ItemCategorizer } from "./item-categorizer.port";
import type { CategorySource } from "./retail.types";

const PRODUCTS_PER_REQUEST = 50;

type OpenItem = {
	id: string;
	store: string;
	title: string;
	department: string | null;
	productKey: string;
};
type Answer = { categoryId: string | null; source: CategorySource };

/** Same product, same key. Titles stand in for stores that show no product id. */
const productKey = sql<string>`coalesce(${retailOrderItem.productId}, 'title:' || lower(${retailOrderItem.title}))`;

/** Gives each item a Category: the User's earlier choice, then the department, then AI. */
@Injectable()
export class ItemCategoriesService {
	private readonly logger = new Logger(ItemCategoriesService.name);

	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		@Inject(ITEM_CATEGORIZER) private readonly categorizer: ItemCategorizer,
		private readonly categories: CategoriesService,
	) {}

	/** Fills in the items that have no Category yet. An AI failure leaves them for the next sync. */
	async fillIn(userId: string) {
		const items = await this.openItems(userId);
		if (items.length === 0) {
			return;
		}
		const categories = await this.expenseCategories(userId);
		const remembered = await this.remembered(userId);
		const unknown: OpenItem[] = [];
		for (const item of items) {
			const known = knownAnswer(item, remembered.get(keyOf(item)), categories);
			if (known?.categoryId) {
				await this.setCategory(userId, item.id, known);
			} else if (!known) {
				unknown.push(item);
			}
		}
		await this.askCategorizer(userId, unknown, categories);
	}

	/** The User's own pick. It is remembered for the product and fills its other open items. */
	async correct(userId: string, itemId: string, categoryId: string) {
		const [item] = await this.items(userId, eq(retailOrderItem.id, itemId));
		if (!item) {
			throw new NotFoundException("Item not found");
		}
		const categories = await this.expenseCategories(userId);
		if (!categories.some((row) => row.id === categoryId)) {
			throw new BadRequestException("Category not found");
		}
		const answer: Answer = { categoryId, source: "user" };
		await this.setCategory(userId, itemId, answer);
		await this.remember(userId, item, answer);
		const sameProduct = (await this.openItems(userId)).filter((row) => keyOf(row) === keyOf(item));
		for (const open of sameProduct) {
			await this.setCategory(userId, open.id, answer);
		}
	}

	private openItems(userId: string) {
		return this.items(userId, isNull(retailOrderItem.categoryId));
	}

	private items(userId: string, where: ReturnType<typeof eq>): Promise<OpenItem[]> {
		return this.db
			.select({
				id: retailOrderItem.id,
				store: retailAccount.store,
				title: retailOrderItem.title,
				department: retailOrderItem.department,
				productKey,
			})
			.from(retailOrderItem)
			.innerJoin(retailOrder, eq(retailOrderItem.orderId, retailOrder.id))
			.innerJoin(retailAccount, eq(retailOrder.accountId, retailAccount.id))
			.where(and(eq(retailOrderItem.userId, userId), where));
	}

	private async remembered(userId: string) {
		const rows = await this.db
			.select()
			.from(retailProductCategory)
			.where(eq(retailProductCategory.userId, userId));
		return new Map(rows.map((row) => [keyOf(row), row]));
	}

	private async expenseCategories(userId: string) {
		const { byId } = await this.categories.lookup(userId);
		return [...byId.values()].filter((row) => row.kind === "expense" && !row.isUncategorized);
	}

	private async askCategorizer(
		userId: string,
		items: OpenItem[],
		categories: { id: string; name: string }[],
	) {
		if (!this.categorizer.isConfigured || categories.length === 0) {
			return;
		}
		const products = [...groupBy(items, keyOf).values()];
		const idByName = new Map(categories.map((row) => [row.name, row.id]));
		for (let start = 0; start < products.length; start += PRODUCTS_PER_REQUEST) {
			const batch = products.slice(start, start + PRODUCTS_PER_REQUEST);
			const names = await this.answersFor(batch, [...idByName.keys()]);
			if (!names) {
				return;
			}
			for (const [index, sameProduct] of batch.entries()) {
				const answer: Answer = {
					categoryId: idByName.get(names[index] ?? "") ?? null,
					source: "ai",
				};
				await this.saveAnswer(userId, sameProduct, answer);
			}
		}
	}

	private async answersFor(products: OpenItem[][], categoryNames: string[]) {
		const items = products.flatMap(([first]) =>
			first ? [{ title: first.title, department: first.department }] : [],
		);
		try {
			return await this.categorizer.categorize(items, categoryNames);
		} catch (error) {
			// The name only: a provider's message can quote the titles it was sent.
			const reason = error instanceof Error ? error.name : "unknown error";
			this.logger.warn(`Item categories failed: ${reason}`);
			return null;
		}
	}

	private async saveAnswer(userId: string, sameProduct: OpenItem[], answer: Answer) {
		const [product] = sameProduct;
		if (!product) {
			return;
		}
		await this.remember(userId, product, answer);
		if (answer.categoryId) {
			for (const item of sameProduct) {
				await this.setCategory(userId, item.id, answer);
			}
		}
	}

	private async setCategory(userId: string, itemId: string, answer: Answer) {
		await this.db
			.update(retailOrderItem)
			.set({ categoryId: answer.categoryId, categorySource: answer.source })
			.where(and(eq(retailOrderItem.userId, userId), eq(retailOrderItem.id, itemId)));
	}

	private async remember(userId: string, product: OpenItem, answer: Answer) {
		const values = {
			categoryId: answer.categoryId,
			source: answer.source,
			updatedAt: new Date(),
		};
		await this.db
			.insert(retailProductCategory)
			.values({ ...values, userId, store: product.store, productKey: product.productKey })
			.onConflictDoUpdate({
				target: [
					retailProductCategory.userId,
					retailProductCategory.store,
					retailProductCategory.productKey,
				],
				set: values,
			});
	}
}

function keyOf(row: { store: string; productKey: string }) {
	return `${row.store}:${row.productKey}`;
}

/** Null when nothing is known. A Category of null is AI's "unsure", which is not asked again. */
function knownAnswer(
	item: OpenItem,
	remembered: { categoryId: string | null; source: string } | undefined,
	categories: Parameters<typeof categoryForDepartment>[1],
): Answer | null {
	const isUsable = (id: string | null) => id === null || categories.some((row) => row.id === id);
	if (remembered?.source === "user" && isUsable(remembered.categoryId)) {
		return { categoryId: remembered.categoryId, source: "user" };
	}
	const fromDepartment = categoryForDepartment(item.department, categories);
	if (fromDepartment) {
		return { categoryId: fromDepartment.id, source: "department" };
	}
	return remembered && isUsable(remembered.categoryId)
		? { categoryId: remembered.categoryId, source: "ai" }
		: null;
}
