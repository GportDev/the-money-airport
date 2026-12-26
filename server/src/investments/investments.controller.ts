import { BadRequestException, Controller, Get, Query } from "@nestjs/common";
import { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { InvestmentsService } from "./investments.service";
import { INVESTMENT_RANGES } from "./investments.types";

const investmentsQuery = z.object({ range: z.enum(INVESTMENT_RANGES).default("1m") });

@Controller("investments")
export class InvestmentsController {
	constructor(private readonly investments: InvestmentsService) {}

	@Get()
	async get(@BooksOwner() owner: { id: string }, @Query() query: unknown) {
		const parsed = investmentsQuery.safeParse(query);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return { data: await this.investments.get(owner.id, parsed.data.range) };
	}
}
