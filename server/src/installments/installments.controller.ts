import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	Param,
	ParseUUIDPipe,
	Put,
} from "@nestjs/common";
import { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { InstallmentsService } from "./installments.service";

type User = { id: string };

const MAX_INSTALLMENTS = 60;

const planBody = z
	.object({
		count: z.number().int().min(2).max(MAX_INSTALLMENTS),
		firstMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
		installmentAmount: z.number().int().min(1).optional(),
	})
	.strict();

@Controller()
export class InstallmentsController {
	constructor(private readonly installments: InstallmentsService) {}

	@Put("transactions/:id/installments")
	async set(
		@BooksOwner() owner: User,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const parsed = planBody.safeParse(body);
		if (!parsed.success) throw new BadRequestException(parsed.error.message);
		return { data: await this.installments.set(owner.id, id, parsed.data) };
	}

	@Delete("transactions/:id/installments")
	async remove(@BooksOwner() owner: User, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.installments.remove(owner.id, id) };
	}

	@Get("accounts/:id/installments")
	async forAccount(@BooksOwner() owner: User, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.installments.forAccount(owner.id, id) };
	}
}
