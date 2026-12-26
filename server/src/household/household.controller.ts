import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
} from "@nestjs/common";
import { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { CurrentUser } from "../auth/current-user.decorator";
import { OwnerOnly } from "../auth/owner-only.decorator";
import { HouseholdService } from "./household.service";
import { MAX_PERSON_NAME } from "./household-people";

const personBody = z.object({
	name: z
		.string("Enter a name")
		.trim()
		.min(1, "Enter a name")
		.max(MAX_PERSON_NAME, `Use at most ${MAX_PERSON_NAME} characters`),
});

@Controller("household")
export class HouseholdController {
	constructor(private readonly household: HouseholdService) {}

	@Get()
	async get(@BooksOwner() owner: { id: string }, @CurrentUser() login: { id: string }) {
		return { data: await this.household.get(owner.id, login.id) };
	}

	@OwnerOnly()
	@Post("people")
	async addPerson(@BooksOwner() owner: { id: string }, @Body() body: unknown) {
		return { data: await this.household.addPerson(owner.id, parseName(body)) };
	}

	@OwnerOnly()
	@Patch("people/:id")
	async renamePerson(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		return { data: await this.household.renamePerson(owner.id, id, parseName(body)) };
	}

	@OwnerOnly()
	@Delete("people/:id")
	async removePerson(@BooksOwner() owner: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.household.removePerson(owner.id, id) };
	}

	@OwnerOnly()
	@Delete("people/:id/access")
	async removeAccess(@BooksOwner() owner: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.household.removeAccess(owner.id, id) };
	}

	@Post("leave")
	@HttpCode(200)
	async leave(@BooksOwner() owner: { id: string }, @CurrentUser() login: { id: string }) {
		return { data: await this.household.leave(owner.id, login.id) };
	}
}

/** The form shows this message under the field, so it is the plain text of the first problem. */
function parseName(body: unknown) {
	const parsed = personBody.safeParse(body);
	if (!parsed.success) {
		throw new BadRequestException(parsed.error.issues[0]?.message);
	}
	return parsed.data.name;
}
