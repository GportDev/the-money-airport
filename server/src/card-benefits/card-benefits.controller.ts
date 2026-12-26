import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Param,
	ParseUUIDPipe,
	Put,
} from "@nestjs/common";
import { BooksOwner } from "../auth/books-owner.decorator";
import { cardBenefitsBody } from "./card-benefits.schemas";
import { CardBenefitsService } from "./card-benefits.service";

/** Card benefits hang off a credit BankAccount. */
@Controller("accounts")
export class CardBenefitsController {
	constructor(private readonly benefits: CardBenefitsService) {}

	@Put(":id/card-benefits")
	async upsert(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const parsed = cardBenefitsBody.safeParse(body);
		if (!parsed.success) throw new BadRequestException(parsed.error.message);
		return { data: await this.benefits.upsert(owner.id, id, parsed.data) };
	}

	@Delete(":id/card-benefits")
	async remove(@BooksOwner() owner: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.benefits.remove(owner.id, id) };
	}
}
