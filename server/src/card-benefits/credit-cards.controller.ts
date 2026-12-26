import { BadRequestException, Body, Controller, Get, Put } from "@nestjs/common";
import { BooksOwner } from "../auth/books-owner.decorator";
import { creditCardOrderBody } from "./card-benefits.schemas";
import { CreditCardsService } from "./credit-cards.service";
import { presetSummaries } from "./presets";

@Controller("credit-cards")
export class CreditCardsController {
	constructor(private readonly cards: CreditCardsService) {}

	@Get()
	async list(@BooksOwner() owner: { id: string }) {
		return { data: await this.cards.list(owner.id) };
	}

	@Get("presets")
	presets() {
		return { data: presetSummaries() };
	}

	@Put("order")
	async reorder(@BooksOwner() owner: { id: string }, @Body() body: unknown) {
		const parsed = creditCardOrderBody.safeParse(body);
		if (!parsed.success) throw new BadRequestException(parsed.error.message);
		return { data: await this.cards.reorder(owner.id, parsed.data.accountIds) };
	}
}
