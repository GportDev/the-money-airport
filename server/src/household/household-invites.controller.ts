import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	HttpCode,
	Param,
	ParseUUIDPipe,
	Post,
} from "@nestjs/common";
import { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { CurrentUser } from "../auth/current-user.decorator";
import { OwnerOnly } from "../auth/owner-only.decorator";
import { Public } from "../auth/public.decorator";
import { HouseholdInvitesService } from "./household-invites.service";

const MAX_EMAIL = 254;
const MAX_TOKEN = 200;

const inviteBody = z.object({
	email: z.string().trim().max(MAX_EMAIL).pipe(z.email()),
});

// In the body, not the path, so the token stays out of request logs.
const tokenBody = z.object({ token: z.string().min(1).max(MAX_TOKEN) });

@Controller("household")
export class HouseholdInvitesController {
	constructor(private readonly invites: HouseholdInvitesService) {}

	@OwnerOnly()
	@Post("people/:id/invite")
	async create(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const parsed = inviteBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException("Enter a valid email");
		}
		return { data: await this.invites.create(owner.id, id, parsed.data.email) };
	}

	@OwnerOnly()
	@Delete("people/:id/invite")
	async cancel(@BooksOwner() owner: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.invites.cancel(owner.id, id) };
	}

	@Public()
	@Post("invites/preview")
	@HttpCode(200)
	async preview(@Body() body: unknown) {
		return { data: await this.invites.preview(parseToken(body)) };
	}

	@Post("invites/accept")
	@HttpCode(200)
	async accept(@CurrentUser() login: { id: string; email: string }, @Body() body: unknown) {
		return { data: await this.invites.accept(login, parseToken(body)) };
	}
}

function parseToken(body: unknown) {
	const parsed = tokenBody.safeParse(body);
	if (!parsed.success) {
		throw new BadRequestException("Enter an invite token");
	}
	return parsed.data.token;
}
