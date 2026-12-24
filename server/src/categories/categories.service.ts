import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { deleteOwnLine, moveOwnLine } from "../budgets/own-line";
import { DATABASE } from "../db/db.module";
import { category } from "../db/schema/category";
import { transaction } from "../db/schema/transaction";
import {
	type BudgetGroup,
	budgetGroupFor,
	type CategoryKind,
	DEFAULT_CATEGORIES,
	nextCategoryColor,
	TRANSFER,
} from "./category-defaults";
import { assertCanChangeGroup, assertGroupFields, moveIntoGroup } from "./category-groups";

export type CategoryDto = {
	id: string;
	name: string;
	color: string;
	icon: string;
	kind: CategoryKind;
	budgetGroup: BudgetGroup | null;
	isDefault: boolean;
	isUncategorized: boolean;
	/** Transactions keep their own Category and count under the group instead. */
	isGroup: boolean;
	/** Groups only: the days it covers, or null. */
	startsOn: string | null;
	endsOn: string | null;
	isArchived: boolean;
};

type CategoryInput = {
	name: string;
	/** Picked for a new Category when left out. */
	color?: string;
	icon: string;
	kind: CategoryKind;
	budgetGroup?: BudgetGroup | null;
	isGroup?: boolean;
	startsOn?: string | null;
	endsOn?: string | null;
	isArchived?: boolean;
};

@Injectable()
export class CategoriesService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	/**
	 * Seeds the default Categories once per User. A User who deletes a default keeps it deleted,
	 * except that a User with no transfer Category gets Transfer back: it is how a Transaction
	 * is marked as a Transfer.
	 */
	async ensureDefaults(userId: string) {
		const existing = await this.db
			.select({ kind: category.kind, isUncategorized: category.isUncategorized })
			.from(category)
			.where(
				and(
					eq(category.userId, userId),
					or(eq(category.isUncategorized, true), eq(category.kind, "transfer")),
				),
			)
			.orderBy(desc(category.isUncategorized))
			.limit(2);
		const isSeeded = existing.some((row) => row.isUncategorized);
		const hasTransfer = existing.some((row) => row.kind === "transfer");
		if (isSeeded && hasTransfer) {
			return;
		}
		const seeds = isSeeded
			? DEFAULT_CATEGORIES.filter((seed) => seed.name === TRANSFER)
			: DEFAULT_CATEGORIES;
		await this.db
			.insert(category)
			.values(
				seeds.map((seed) => ({
					userId,
					name: seed.name,
					icon: seed.icon,
					color: seed.color,
					kind: seed.kind,
					budgetGroup: seed.budgetGroup,
					isDefault: true,
					isUncategorized: seed.isUncategorized ?? false,
				})),
			)
			.onConflictDoNothing();
	}

	async list(userId: string): Promise<CategoryDto[]> {
		await this.ensureDefaults(userId);
		const rows = await this.db
			.select()
			.from(category)
			.where(eq(category.userId, userId))
			.orderBy(asc(category.kind), asc(category.name));
		return rows.map(toDto);
	}

	/** The Categories a Transaction can have as its own (never a group), plus Uncategorized. */
	async lookup(userId: string) {
		const rows = (await this.list(userId)).filter((row) => !row.isGroup);
		const byName = new Map(rows.map((row) => [row.name.toLowerCase(), row]));
		const uncategorized = rows.find((row) => row.isUncategorized);
		if (!uncategorized) {
			throw new Error("Uncategorized Category is missing");
		}
		return { byName, byId: new Map(rows.map((row) => [row.id, row])), uncategorized };
	}

	async owned(userId: string, id: string) {
		const [row] = await this.db
			.select()
			.from(category)
			.where(and(eq(category.id, id), eq(category.userId, userId)))
			.limit(1);
		if (!row) {
			throw new NotFoundException("Category not found");
		}
		return row;
	}

	/** Throws unless `id` is one of the User's groups. */
	async assertGroup(userId: string, id: string) {
		const [row] = await this.db
			.select({ id: category.id })
			.from(category)
			.where(and(eq(category.id, id), eq(category.userId, userId), eq(category.isGroup, true)))
			.limit(1);
		if (!row) {
			throw new BadRequestException("Group not found");
		}
	}

	private async unusedColor(userId: string) {
		const rows = await this.db
			.select({ color: category.color })
			.from(category)
			.where(eq(category.userId, userId));
		return nextCategoryColor(rows.map((row) => row.color ?? ""));
	}

	async create(userId: string, input: CategoryInput) {
		await this.ensureDefaults(userId);
		const group = {
			kind: input.kind,
			isGroup: input.isGroup ?? false,
			startsOn: input.startsOn ?? null,
			endsOn: input.endsOn ?? null,
			isArchived: input.isArchived ?? false,
		};
		assertGroupFields(group);
		const [row] = await this.db
			.insert(category)
			.values({
				userId,
				name: input.name.trim(),
				color: input.color ?? (await this.unusedColor(userId)),
				icon: input.icon,
				...group,
				budgetGroup: budgetGroupFor(input.kind, input.budgetGroup),
			})
			.onConflictDoNothing()
			.returning();
		if (!row) {
			throw new BadRequestException("A Category with that name already exists");
		}
		return toDto(row);
	}

	async update(userId: string, id: string, input: Partial<CategoryInput>) {
		const existing = await this.owned(userId, id);
		const kind = input.kind ?? (existing.kind as CategoryKind);
		if (existing.isUncategorized && input.kind && input.kind !== existing.kind) {
			throw new BadRequestException("Uncategorized keeps its kind");
		}
		const group = {
			kind,
			isGroup: input.isGroup ?? existing.isGroup,
			startsOn: input.startsOn === undefined ? existing.startsOn : input.startsOn,
			endsOn: input.endsOn === undefined ? existing.endsOn : input.endsOn,
			isArchived: input.isArchived ?? existing.isArchived,
		};
		assertGroupFields(group);
		assertCanChangeGroup(existing, group.isGroup);
		const budgetGroup = budgetGroupFor(
			kind,
			input.budgetGroup !== undefined ? input.budgetGroup : (existing.budgetGroup as BudgetGroup),
		);
		try {
			return await this.db.transaction(async (tx) => {
				const [row] = await tx
					.update(category)
					.set({
						name: input.name?.trim() ?? existing.name,
						color: input.color ?? existing.color,
						icon: input.icon ?? existing.icon,
						...group,
						budgetGroup,
					})
					.where(and(eq(category.id, id), eq(category.userId, userId)))
					.returning();
				if (!row) {
					throw new NotFoundException("Category not found");
				}
				if (row.isGroup && !existing.isGroup) await moveIntoGroup(tx, userId, row.id);
				await moveOwnLine(tx, userId, existing, row);
				return toDto(row);
			});
		} catch (error) {
			if (isUniqueViolation(error)) {
				throw new BadRequestException("A Category with that name already exists");
			}
			throw error;
		}
	}

	/**
	 * Moves the Category's Transactions to Uncategorized, then deletes it with its own plan line.
	 * A group's Transactions have their own Category already; they just leave the group.
	 */
	async remove(userId: string, id: string) {
		const existing = await this.owned(userId, id);
		if (existing.isUncategorized) {
			throw new BadRequestException("Uncategorized cannot be deleted");
		}
		const { uncategorized } = await this.lookup(userId);
		await this.db.transaction(async (tx) => {
			await tx
				.update(transaction)
				.set({ categoryId: uncategorized.id, updatedAt: sql`now()` })
				.where(and(eq(transaction.userId, userId), eq(transaction.categoryId, id)));
			await deleteOwnLine(tx, userId, existing);
			await tx.delete(category).where(and(eq(category.id, id), eq(category.userId, userId)));
		});
		return { success: true };
	}
}

function toDto(row: typeof category.$inferSelect): CategoryDto {
	return {
		id: row.id,
		name: row.name,
		color: row.color,
		icon: row.icon,
		kind: row.kind as CategoryKind,
		budgetGroup: (row.budgetGroup as BudgetGroup | null) ?? null,
		isDefault: row.isDefault,
		isUncategorized: row.isUncategorized,
		isGroup: row.isGroup,
		startsOn: row.startsOn,
		endsOn: row.endsOn,
		isArchived: row.isArchived,
	};
}

function isUniqueViolation(error: unknown) {
	return Boolean(
		error &&
			typeof error === "object" &&
			(("code" in error && error.code === "23505") ||
				("cause" in error &&
					error.cause &&
					typeof error.cause === "object" &&
					"code" in error.cause &&
					error.cause.code === "23505")),
	);
}
