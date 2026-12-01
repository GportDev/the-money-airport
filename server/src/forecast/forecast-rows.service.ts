import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { SAVINGS_TRANSFER } from "../categories/category-defaults";
import { DATABASE } from "../db/db.module";
import { forecastCell, forecastRow } from "../db/schema/forecast";
import type { ForecastRowDto, RowInput, RowPatch } from "./forecast.types";
import { ForecastSectionsService } from "./forecast-sections.service";
import { type Installments, installmentsOf, monthIndex } from "./installments";
import { assertPlanLinks } from "./plan-links";
import type { SectionType } from "./projection";
import { recurringLinkOf } from "./recurring-line";

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

@Injectable()
export class ForecastRowsService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly sections: ForecastSectionsService,
	) {}

	async create(userId: string, input: RowInput): Promise<ForecastRowDto> {
		const section = await this.sections.owned(userId, input.sectionId);
		assertFundOnlyOnSavings(section.type, input.goalId);
		await assertPlanLinks(this.db, userId, input);
		const [row] = await this.db
			.insert(forecastRow)
			.values({
				userId,
				sectionId: section.id,
				name: input.name,
				dayOfMonth: input.dayOfMonth ?? null,
				categoryId: input.categoryId ?? null,
				recurringLineId: input.recurringItemId ?? null,
				bankAccountId: input.bankAccountId ?? null,
				goalId: input.goalId ?? null,
				...installmentColumns(input.installments),
				sortOrder: await this.nextSortOrder(userId, section.id),
			})
			.returning();
		if (!row) throw new NotFoundException();
		return toDto(row);
	}

	async update(userId: string, id: string, patch: RowPatch): Promise<ForecastRowDto> {
		const existing = await this.owned(userId, id);
		const section = await this.sections.owned(userId, existing.sectionId);
		assertFundOnlyOnSavings(section.type, patch.goalId);
		await assertPlanLinks(this.db, userId, patch);
		const { installments, recurringItemId, ...fields } = patch;
		const [row] = await this.db
			.update(forecastRow)
			.set({
				...fields,
				...installmentColumns(installments),
				...recurringLinkColumn(id, recurringItemId),
			})
			.where(and(eq(forecastRow.id, id), eq(forecastRow.userId, userId)))
			.returning();
		if (!row) throw new NotFoundException();
		const dto = toDto(row);
		if (dto.installments) await this.clearAfter(id, dto.installments.lastMonth);
		return dto;
	}

	/** Writes Plan amounts for one year; `copyToAll` spreads the first given amount to all months. */
	async setAmounts(
		userId: string,
		id: string,
		input: { year: number; amounts: Record<number, number>; copyToAll?: boolean },
	): Promise<ForecastRowDto> {
		const row = await this.owned(userId, id);
		const entries = amountEntries(input.amounts, input.copyToAll ?? false).filter(([month]) =>
			isWithinInstallments(row, input.year, month),
		);
		if (entries.length > 0) {
			await this.db
				.insert(forecastCell)
				.values(
					entries.map(([month, amount]) => ({
						forecastRowId: id,
						year: input.year,
						month,
						amount,
					})),
				)
				.onConflictDoUpdate({
					target: [forecastCell.forecastRowId, forecastCell.year, forecastCell.month],
					set: { amount: sql`excluded.amount`, updatedAt: new Date() },
				});
		}
		return row;
	}

	async remove(userId: string, id: string) {
		await this.owned(userId, id);
		await this.db
			.delete(forecastRow)
			.where(and(eq(forecastRow.id, id), eq(forecastRow.userId, userId)));
		return { success: true };
	}

	async owned(userId: string, id: string): Promise<ForecastRowDto> {
		const [row] = await this.db
			.select()
			.from(forecastRow)
			.where(and(eq(forecastRow.id, id), eq(forecastRow.userId, userId)))
			.limit(1);
		if (!row) throw new NotFoundException("Row not found");
		return toDto(row);
	}

	/** An installment row ends for real: Plan amounts after its last month go. */
	private async clearAfter(rowId: string, lastMonth: string) {
		await this.db
			.delete(forecastCell)
			.where(
				and(
					eq(forecastCell.forecastRowId, rowId),
					sql`${forecastCell.year} * 12 + ${forecastCell.month} - 1 > ${monthIndex(lastMonth)}`,
				),
			);
	}

	private async nextSortOrder(userId: string, sectionId: string) {
		const [row] = await this.db
			.select({ count: sql<number>`count(*)::int` })
			.from(forecastRow)
			.where(and(eq(forecastRow.userId, userId), eq(forecastRow.sectionId, sectionId)));
		return row?.count ?? 0;
	}
}

/** PRD F12.10: income → revenue, Savings Transfer → savings, fixed → fixed, the rest variable. */
export function sectionTypeFor(item: { name: string; kind: string; budgetGroup: string | null }) {
	if (item.kind === "income") return "revenue";
	if (item.name === SAVINGS_TRANSFER) return "savings";
	return item.budgetGroup === "fixed" ? "fixed_expense" : "variable_expense";
}

function assertFundOnlyOnSavings(type: SectionType, goalId: string | null | undefined) {
	if (goalId && type !== "savings") {
		throw new BadRequestException("Only savings rows can point at a Fund");
	}
}

function amountEntries(amounts: Record<number, number>, copyToAll: boolean): [number, number][] {
	const given = Object.entries(amounts)
		.map(([month, amount]) => [Number(month), amount] as [number, number])
		.sort((a, b) => a[0] - b[0]);
	const first = given[0];
	if (!copyToAll || !first) {
		return given;
	}
	return MONTHS.map((month) => [month, first[1]]);
}

export function toDto(row: typeof forecastRow.$inferSelect): ForecastRowDto {
	return {
		id: row.id,
		sectionId: row.sectionId,
		name: row.name,
		dayOfMonth: row.dayOfMonth,
		categoryId: row.categoryId,
		recurringItemId: recurringLinkOf(row),
		bankAccountId: row.bankAccountId,
		goalId: row.goalId,
		sortOrder: row.sortOrder,
		installments: installmentsOf(row),
	};
}

/** A Recurring line's link to itself means no link: it already reads its own merchant. */
function recurringLinkColumn(rowId: string, recurringItemId: string | null | undefined) {
	if (recurringItemId === undefined) return {};
	return { recurringLineId: recurringItemId === rowId ? null : recurringItemId };
}

/** `undefined` leaves the columns alone; null clears them. */
function installmentColumns(installments: Installments | null | undefined) {
	if (installments === undefined) return {};
	return {
		installmentCount: installments?.count ?? null,
		firstInstallmentMonth: installments?.firstMonth ?? null,
	};
}

function isWithinInstallments(row: ForecastRowDto, year: number, month: number) {
	if (!row.installments) return true;
	return (
		monthIndex(`${year}-${String(month).padStart(2, "0")}`) <=
		monthIndex(row.installments.lastMonth)
	);
}
