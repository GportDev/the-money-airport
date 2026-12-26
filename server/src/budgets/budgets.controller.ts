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
	Query,
} from "@nestjs/common";
import { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { personParam } from "../household/person-filter";
import { BudgetsService } from "./budgets.service";

const MAX_PLANNED_CENTS = 2_000_000_000;

const monthStart = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/, "Use the first day of the month");
const amount = z.number().int().min(0).max(MAX_PLANNED_CENTS);

const monthQuery = z.object({
	year: z.coerce.number().int().min(1970).max(2100).optional(),
	month: z.coerce.number().int().min(1).max(12).optional(),
	person: personParam,
});

const createBody = z.object({ categoryId: z.string().uuid(), month: monthStart, amount });
const updateBody = z.object({ amount });
const copyBody = z.object({ targetMonth: monthStart });

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
	const parsed = schema.safeParse(input);
	if (!parsed.success) {
		throw new BadRequestException(parsed.error.message);
	}
	return parsed.data;
}

@Controller("budgets")
export class BudgetsController {
	constructor(private readonly budgets: BudgetsService) {}

	@Get()
	async month(@BooksOwner() owner: { id: string }, @Query() query: unknown) {
		const now = new Date();
		const {
			year = now.getUTCFullYear(),
			month = now.getUTCMonth() + 1,
			person,
		} = parse(monthQuery, query);
		return { data: await this.budgets.month(owner.id, year, month, person) };
	}

	@Post()
	async create(@BooksOwner() owner: { id: string }, @Body() body: unknown) {
		return { data: await this.budgets.upsert(owner.id, parse(createBody, body)) };
	}

	@Post("copy-previous")
	async copyPrevious(@BooksOwner() owner: { id: string }, @Body() body: unknown) {
		const { targetMonth } = parse(copyBody, body);
		return { data: await this.budgets.copyPrevious(owner.id, targetMonth) };
	}

	@Patch(":id")
	async update(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		return { data: await this.budgets.update(owner.id, id, parse(updateBody, body).amount) };
	}

	@Delete(":id")
	async remove(@BooksOwner() owner: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.budgets.remove(owner.id, id) };
	}
}
