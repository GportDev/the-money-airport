import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { forecastSection } from "../db/schema/forecast";
import type { ForecastSectionDto } from "./forecast.types";
import type { SectionType } from "./projection";

const DEFAULT_SECTIONS: { name: string; type: SectionType }[] = [
	{ name: "Revenue", type: "revenue" },
	{ name: "Savings", type: "savings" },
	{ name: "Fixed expenses", type: "fixed_expense" },
	{ name: "Variable expenses", type: "variable_expense" },
];

@Injectable()
export class ForecastSectionsService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	/** Sections in display order; a User with none gets the four defaults first. */
	async list(userId: string): Promise<ForecastSectionDto[]> {
		await ensureSections(this.db, userId);
		return this.rows(userId);
	}

	sectionIdFor(userId: string, type: SectionType) {
		return sectionIdFor(this.db, userId, type);
	}

	async create(userId: string, input: { name: string; type: SectionType }) {
		const sections = await this.list(userId);
		const [row] = await this.db
			.insert(forecastSection)
			.values({ ...input, userId, sortOrder: sections.length })
			.returning();
		if (!row) throw new NotFoundException();
		return toDto(row);
	}

	async update(userId: string, id: string, input: { name?: string; sortOrder?: number }) {
		await this.owned(userId, id);
		const [row] = await this.db
			.update(forecastSection)
			.set(input)
			.where(and(eq(forecastSection.id, id), eq(forecastSection.userId, userId)))
			.returning();
		if (!row) throw new NotFoundException();
		return toDto(row);
	}

	async remove(userId: string, id: string) {
		await this.owned(userId, id);
		await this.db
			.delete(forecastSection)
			.where(and(eq(forecastSection.id, id), eq(forecastSection.userId, userId)));
		return { success: true };
	}

	async owned(userId: string, id: string): Promise<ForecastSectionDto> {
		const [row] = await this.db
			.select()
			.from(forecastSection)
			.where(and(eq(forecastSection.id, id), eq(forecastSection.userId, userId)))
			.limit(1);
		if (!row) throw new NotFoundException("Section not found");
		return toDto(row);
	}

	private async rows(userId: string) {
		const rows = await this.db
			.select()
			.from(forecastSection)
			.where(eq(forecastSection.userId, userId))
			.orderBy(asc(forecastSection.sortOrder), asc(forecastSection.createdAt));
		return rows.map(toDto);
	}
}

async function ensureSections(db: PostgresJsDatabase, userId: string) {
	const [existing] = await db
		.select({ id: forecastSection.id })
		.from(forecastSection)
		.where(eq(forecastSection.userId, userId))
		.limit(1);
	if (existing) return;
	await db
		.insert(forecastSection)
		.values(DEFAULT_SECTIONS.map((section, index) => ({ ...section, userId, sortOrder: index })))
		.onConflictDoNothing();
}

/** The User's first section of `type`, created under its default name when there is none. */
export async function sectionIdFor(db: PostgresJsDatabase, userId: string, type: SectionType) {
	await ensureSections(db, userId);
	const [found] = await db
		.select({ id: forecastSection.id })
		.from(forecastSection)
		.where(and(eq(forecastSection.userId, userId), eq(forecastSection.type, type)))
		.orderBy(asc(forecastSection.sortOrder), asc(forecastSection.createdAt))
		.limit(1);
	if (found) return found.id;
	const name = DEFAULT_SECTIONS.find((section) => section.type === type)?.name ?? type;
	const [created] = await db
		.insert(forecastSection)
		.values({ userId, name, type, sortOrder: DEFAULT_SECTIONS.length })
		.returning({ id: forecastSection.id });
	if (!created) throw new Error("Could not create forecast section");
	return created.id;
}

function toDto(row: typeof forecastSection.$inferSelect): ForecastSectionDto {
	return {
		id: row.id,
		name: row.name,
		// Narrowed on write by the controller's enum.
		type: row.type as SectionType,
		sortOrder: row.sortOrder,
	};
}
