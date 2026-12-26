import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Put,
	Query,
} from "@nestjs/common";
import type { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { DebtPlanService } from "./debt-plan.service";
import {
	amountsBody,
	debtOrderBody,
	debtQuery,
	monthViewQuery,
	oneOffBody,
	oneOffPatch,
	oneOffQuery,
	rowBody,
	rowPatch,
	sectionBody,
	sectionPatch,
	yearQuery,
} from "./forecast.schemas";
import { ForecastRowsService } from "./forecast-rows.service";
import { ForecastSectionsService } from "./forecast-sections.service";
import { ForecastViewsService } from "./forecast-views.service";
import { ForecastYearService } from "./forecast-year.service";
import { OneOffsService } from "./one-offs.service";

type User = { id: string };

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
	const parsed = schema.safeParse(input);
	if (!parsed.success) {
		throw new BadRequestException(parsed.error.message);
	}
	return parsed.data;
}

@Controller("forecast")
export class ForecastController {
	constructor(
		private readonly sections: ForecastSectionsService,
		private readonly rows: ForecastRowsService,
		private readonly oneOffs: OneOffsService,
		private readonly year: ForecastYearService,
		private readonly views: ForecastViewsService,
		private readonly debt: DebtPlanService,
	) {}

	@Get("sections")
	async listSections(@BooksOwner() owner: User, @Query() query: unknown) {
		const { year } = parse(yearQuery, query);
		return { data: await this.year.sectionsFor(owner.id, year) };
	}

	@Post("sections")
	async createSection(@BooksOwner() owner: User, @Body() body: unknown) {
		return { data: await this.sections.create(owner.id, parse(sectionBody, body)) };
	}

	@Patch("sections/:id")
	async updateSection(
		@BooksOwner() owner: User,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		return { data: await this.sections.update(owner.id, id, parse(sectionPatch, body)) };
	}

	@Delete("sections/:id")
	removeSection(@BooksOwner() owner: User, @Param("id", ParseUUIDPipe) id: string) {
		return this.sections.remove(owner.id, id);
	}

	@Post("rows")
	async createRow(@BooksOwner() owner: User, @Body() body: unknown) {
		return { data: await this.rows.create(owner.id, parse(rowBody, body)) };
	}

	@Patch("rows/:id")
	async updateRow(
		@BooksOwner() owner: User,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		return { data: await this.rows.update(owner.id, id, parse(rowPatch, body)) };
	}

	@Put("rows/:id/amounts")
	async setAmounts(
		@BooksOwner() owner: User,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const input = parse(amountsBody, body);
		const amounts = Object.fromEntries(
			Object.entries(input.amounts).map(([month, amount]) => [Number(month), amount]),
		);
		return { data: await this.rows.setAmounts(owner.id, id, { ...input, amounts }) };
	}

	@Delete("rows/:id")
	removeRow(@BooksOwner() owner: User, @Param("id", ParseUUIDPipe) id: string) {
		return this.rows.remove(owner.id, id);
	}

	@Get("one-offs")
	async listOneOffs(@BooksOwner() owner: User, @Query() query: unknown) {
		const { year, status } = parse(oneOffQuery, query);
		return { data: await this.oneOffs.list(owner.id, year, status) };
	}

	@Post("one-offs")
	async createOneOff(@BooksOwner() owner: User, @Body() body: unknown) {
		return { data: await this.oneOffs.create(owner.id, parse(oneOffBody, body)) };
	}

	@Patch("one-offs/:id")
	async updateOneOff(
		@BooksOwner() owner: User,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		return { data: await this.oneOffs.update(owner.id, id, parse(oneOffPatch, body)) };
	}

	@Delete("one-offs/:id")
	removeOneOff(@BooksOwner() owner: User, @Param("id", ParseUUIDPipe) id: string) {
		return this.oneOffs.remove(owner.id, id);
	}

	@Get("summary")
	async summary(@BooksOwner() owner: User, @Query() query: unknown) {
		const { year } = parse(yearQuery, query);
		return { data: await this.views.summary(owner.id, year) };
	}

	@Get("debt")
	async debtPlan(@BooksOwner() owner: User, @Query() query: unknown) {
		const { months } = parse(debtQuery, query);
		return { data: await this.debt.plan(owner.id, months) };
	}

	@Get("debt/section")
	async debtSection(@BooksOwner() owner: User, @Query() query: unknown) {
		const { year } = parse(yearQuery, query);
		return { data: await this.debt.section(owner.id, year) };
	}

	@Put("debt/order")
	async debtOrder(@BooksOwner() owner: User, @Body() body: unknown) {
		const { bankAccountIds } = parse(debtOrderBody, body);
		return { data: await this.debt.order(owner.id, bankAccountIds) };
	}

	@Get("month")
	async month(@BooksOwner() owner: User, @Query() query: unknown) {
		const { year, month, currency } = parse(monthViewQuery, query);
		return { data: await this.views.month(owner.id, year, month, currency) };
	}
}
