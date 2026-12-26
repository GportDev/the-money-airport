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
	Put,
	Query,
} from "@nestjs/common";
import { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { emojiIcon } from "../categories/emoji-icon";
import { FundEntriesService } from "./fund-entries.service";
import { GoalsService } from "./goals.service";
import { FUND_ENTRY_KINDS, GOAL_FUNDING, GOAL_TYPES } from "./goals.types";

const MAX_CENTS = 2_000_000_000;

const isoDate = z.iso.date();
const name = z.string().trim().min(1).max(100);
const targetAmount = z.number().int().min(1).max(MAX_CENTS);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const note = z.string().trim().max(500).nullable().optional();

const listQuery = z.object({ type: z.enum(GOAL_TYPES).optional() });

const createBody = z
	.object({
		name,
		type: z.enum(GOAL_TYPES),
		targetAmount,
		targetDate: isoDate.nullable().optional(),
		icon: emojiIcon.optional(),
		color: color.optional(),
		funding: z.enum(GOAL_FUNDING).optional(),
		hostBankAccountId: z.string().uuid().optional(),
	})
	.refine((body) => body.funding !== "fund" || body.type === "save_up", {
		message: "Only save-up Goals can be Funds",
	})
	.refine((body) => body.funding !== "fund" || body.hostBankAccountId, {
		message: "A Fund needs a host BankAccount",
	});

const updateBody = z.object({
	name: name.optional(),
	targetAmount: targetAmount.optional(),
	targetDate: isoDate.nullable().optional(),
	icon: emojiIcon.optional(),
	color: color.optional(),
	sortOrder: z.number().int().min(0).max(10_000).optional(),
});

const accountsBody = z.object({ bankAccountIds: z.array(z.string().uuid()).max(50) });

const manualEntry = z
	.object({
		date: isoDate,
		amount: z.number().int().min(-MAX_CENTS).max(MAX_CENTS),
		kind: z.enum(FUND_ENTRY_KINDS),
		note,
	})
	.refine((body) => (body.kind === "withdrawal" ? body.amount < 0 : body.amount > 0), {
		message: "Deposits and interest are positive; withdrawals are negative",
	});
const entryBody = z.union([z.object({ transactionId: z.string().uuid(), note }), manualEntry]);

const entriesQuery = z.object({ cursor: z.string().uuid().optional() });

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
	const parsed = schema.safeParse(input);
	if (!parsed.success) {
		throw new BadRequestException(parsed.error.message);
	}
	return parsed.data;
}

@Controller("goals")
export class GoalsController {
	constructor(
		private readonly goals: GoalsService,
		private readonly entries: FundEntriesService,
	) {}

	@Get()
	async list(@BooksOwner() owner: { id: string }, @Query() query: unknown) {
		return { data: await this.goals.list(owner.id, parse(listQuery, query).type) };
	}

	@Post()
	async create(@BooksOwner() owner: { id: string }, @Body() body: unknown) {
		return { data: await this.goals.create(owner.id, parse(createBody, body)) };
	}

	@Patch(":id")
	async update(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		return { data: await this.goals.update(owner.id, id, parse(updateBody, body)) };
	}

	@Delete(":id")
	async remove(@BooksOwner() owner: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.goals.remove(owner.id, id) };
	}

	@Put(":id/accounts")
	async setAccounts(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const { bankAccountIds } = parse(accountsBody, body);
		return { data: await this.goals.setAccounts(owner.id, id, bankAccountIds) };
	}

	@Get(":id/entries")
	async listEntries(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Query() query: unknown,
	) {
		return this.entries.list(owner.id, id, parse(entriesQuery, query).cursor);
	}

	@Post(":id/entries")
	async createEntry(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		return { data: await this.entries.create(owner.id, id, parse(entryBody, body)) };
	}

	@Delete(":id/entries/:entryId")
	async removeEntry(
		@BooksOwner() owner: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Param("entryId", ParseUUIDPipe) entryId: string,
	) {
		return { data: await this.entries.remove(owner.id, id, entryId) };
	}
}
