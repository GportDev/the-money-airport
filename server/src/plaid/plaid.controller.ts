import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Headers,
	HttpCode,
	Param,
	Post,
} from "@nestjs/common";
import { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { OwnerOnly } from "../auth/owner-only.decorator";
import { Public } from "../auth/public.decorator";
import { PlaidService } from "./plaid.service";

const exchangeBody = z.object({
	publicToken: z.string().min(1),
	metadata: z
		.object({
			institution: z
				.object({
					institution_id: z.string().optional(),
					name: z.string().optional(),
				})
				.optional(),
		})
		.optional(),
});

const linkTokenBody = z.object({
	itemId: z.string().uuid().optional(),
});

@Controller("plaid")
export class PlaidController {
	constructor(private readonly plaid: PlaidService) {}

	@OwnerOnly()
	@Post("create-link-token")
	@HttpCode(200)
	async createLinkToken(@BooksOwner() owner: { id: string }, @Body() body: unknown) {
		const parsed = linkTokenBody.safeParse(body ?? {});
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return { data: await this.plaid.createLinkToken(owner.id, parsed.data.itemId) };
	}

	@OwnerOnly()
	@Post("exchange-token")
	@HttpCode(200)
	async exchange(@BooksOwner() owner: { id: string }, @Body() body: unknown) {
		const parsed = exchangeBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return {
			data: await this.plaid.exchange(
				owner.id,
				parsed.data.publicToken,
				parsed.data.metadata?.institution?.name,
			),
		};
	}

	@Post("sync-all")
	@HttpCode(200)
	async syncAll(@BooksOwner() owner: { id: string }) {
		return { data: await this.plaid.syncAll(owner.id) };
	}

	@Post("sync/:itemId")
	@HttpCode(200)
	async syncItem(@BooksOwner() owner: { id: string }, @Param("itemId") itemId: string) {
		return { data: await this.plaid.syncItem(owner.id, itemId) };
	}

	@OwnerOnly()
	@Delete("items/:itemId")
	@HttpCode(200)
	async disconnect(@BooksOwner() owner: { id: string }, @Param("itemId") itemId: string) {
		return { data: await this.plaid.disconnect(owner.id, itemId) };
	}

	@OwnerOnly()
	@Post("items/:itemId/reconnect")
	@HttpCode(200)
	async reconnect(@BooksOwner() owner: { id: string }, @Param("itemId") itemId: string) {
		return { data: await this.plaid.reconnect(owner.id, itemId) };
	}

	@Public()
	@Post("webhook")
	@HttpCode(200)
	async webhook(
		@Headers("plaid-verification") verification: string | undefined,
		@Body() rawBody: Buffer | undefined,
	) {
		// main.ts mounts a raw body parser on this route so the JWT body hash can be checked.
		return this.plaid.handleWebhook(verification, rawBody);
	}
}
