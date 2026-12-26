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
} from "@nestjs/common";
import { z } from "zod";
import { CurrentUser } from "../auth/current-user.decorator";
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
	async get(@CurrentUser() user: { id: string }) {
		return { data: await this.household.get(user.id, user.id) };
	}

	@Post("people")
	async addPerson(@CurrentUser() user: { id: string }, @Body() body: unknown) {
		return { data: await this.household.addPerson(user.id, user.id, parseName(body)) };
	}

	@Patch("people/:id")
	async renamePerson(
		@CurrentUser() user: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		return { data: await this.household.renamePerson(user.id, user.id, id, parseName(body)) };
	}

	@Delete("people/:id")
	async removePerson(@CurrentUser() user: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.household.removePerson(user.id, id) };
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
