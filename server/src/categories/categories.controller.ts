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
import { BooksOwner } from "../auth/books-owner.decorator";
import { CategoriesService } from "./categories.service";
import { CATEGORY_KINDS } from "./category-defaults";
import { emojiIcon } from "./emoji-icon";

const kind = z.enum(CATEGORY_KINDS);
const budgetGroup = z.enum(["fixed", "flexible", "non_monthly"]).nullable();
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const isoDate = z.iso.date();
const groupFields = {
	isGroup: z.boolean().optional(),
	startsOn: isoDate.nullable().optional(),
	endsOn: isoDate.nullable().optional(),
	isArchived: z.boolean().optional(),
};

const createBody = z.object({
	name: z.string().trim().min(1).max(60),
	color: color.optional(),
	icon: emojiIcon.default("🏷️"),
	kind: kind.default("expense"),
	budgetGroup: budgetGroup.optional(),
	...groupFields,
});

const updateBody = z.object({
	name: z.string().trim().min(1).max(60).optional(),
	color: color.optional(),
	icon: emojiIcon.optional(),
	kind: kind.optional(),
	budgetGroup: budgetGroup.optional(),
	...groupFields,
});

@Controller("categories")
export class CategoriesController {
	constructor(private readonly categories: CategoriesService) {}

	@Get()
	async list(@BooksOwner() owner: { id: string }) {
		return { data: await this.categories.list(owner.id) };
	}

	@Post()
	async create(@BooksOwner() owner: { id: string }, @Body() body: unknown) {
		const parsed = createBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return { data: await this.categories.create(owner.id, parsed.data) };
	}

	@Patch(":id")
	async update(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const parsed = updateBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return { data: await this.categories.update(owner.id, id, parsed.data) };
	}

	@Delete(":id")
	async remove(@BooksOwner() owner: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.categories.remove(owner.id, id) };
	}
}
