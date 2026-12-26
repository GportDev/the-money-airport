import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	Param,
	ParseUUIDPipe,
	Post,
	Query,
} from "@nestjs/common";
import { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { PlanLinesService } from "./plan-lines.service";

const yearMonth = z.object({
	year: z.coerce.number().int().min(1970).max(2100),
	month: z.coerce.number().int().min(1).max(12),
});

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
	const parsed = schema.safeParse(input);
	if (!parsed.success) {
		throw new BadRequestException(parsed.error.message);
	}
	return parsed.data;
}

@Controller("budgets/lines")
export class PlanLinesController {
	constructor(private readonly lines: PlanLinesService) {}

	@Get()
	async month(@BooksOwner() owner: { id: string }, @Query() query: unknown) {
		const { year, month } = parse(yearMonth, query);
		return { data: await this.lines.month(owner.id, year, month) };
	}

	@Post(":id/paid")
	async markPaid(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const { year, month } = parse(yearMonth, body);
		return { data: await this.lines.markPaid(owner.id, id, year, month) };
	}

	@Delete(":id/paid")
	async unmarkPaid(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Query() query: unknown,
	) {
		const { year, month } = parse(yearMonth, query);
		return { data: await this.lines.unmarkPaid(owner.id, id, year, month) };
	}
}
