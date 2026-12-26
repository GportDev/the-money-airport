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
import { CurrentUser } from "../auth/current-user.decorator";
import { TransactionMerchantsService } from "./transaction-merchants.service";
import { TransactionRefundsService } from "./transaction-refunds.service";
import { TransactionSplitsService } from "./transaction-splits.service";
import { TransactionTransfersService } from "./transaction-transfers.service";
import { TransactionsService } from "./transactions.service";
import { TRANSFER_TAGS } from "./transactions.types";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuidList = z
	.union([z.string(), z.array(z.string())])
	.optional()
	.transform((value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]))
	.pipe(z.array(z.string().uuid()));

const listQuery = z.object({
	cursor: z.string().optional(),
	limit: z.coerce.number().int().min(1).max(200).default(50),
	dateFrom: isoDate.optional(),
	dateTo: isoDate.optional(),
	accountId: uuidList,
	categoryId: uuidList,
	countedIn: uuidList,
	grouped: z.enum(["true", "false"]).optional(),
	search: z.string().trim().max(100).optional(),
	pending: z.enum(["true", "false"]).optional(),
	amountMin: z.coerce.number().int().min(0).optional(),
	amountMax: z.coerce.number().int().min(0).optional(),
	sortDir: z.enum(["asc", "desc"]).default("desc"),
});

const createBody = z.object({
	name: z.string().trim().min(1).max(200),
	amount: z.number().int(),
	date: isoDate,
	categoryId: z.string().uuid().nullable().optional(),
	bankAccountId: z.string().uuid().nullable().optional(),
	personId: z.string().uuid().nullable().optional(),
	notes: z.string().max(2000).nullable().optional(),
	isoCurrencyCode: z.string().min(3).max(4).optional(),
});

const updateBody = z.object({
	categoryId: z.string().uuid().optional(),
	groupId: z.string().uuid().nullable().optional(),
	personId: z.string().uuid().nullable().optional(),
	notes: z.string().max(2000).nullable().optional(),
	tags: z.array(z.enum(TRANSFER_TAGS)).max(1).optional(),
	name: z.string().trim().min(1).max(200).optional(),
	merchantName: z.string().trim().max(200).nullable().optional(),
	amount: z.number().int().optional(),
	date: isoDate.optional(),
	bankAccountId: z.string().uuid().nullable().optional(),
});

const refundBody = z.object({ originalId: z.string().uuid() });

const transferBody = z.object({ otherId: z.string().uuid() }).strict();

const MAX_SPLIT_PARTS = 50;

const splitBody = z.object({
	parts: z
		.array(
			z.object({
				categoryId: z.string().uuid(),
				amount: z.number().int(),
				personId: z.string().uuid().nullable().optional(),
			}),
		)
		.min(2)
		.max(MAX_SPLIT_PARTS),
});

const bulkBody = z.object({
	transactionIds: z.array(z.string().uuid()).min(1).max(500),
	categoryId: z.string().uuid(),
});

const bulkGroupBody = z.object({
	transactionIds: z.array(z.string().uuid()).min(1).max(500),
	groupId: z.string().uuid().nullable(),
});

const bulkPersonBody = z.object({
	transactionIds: z.array(z.string().uuid()).min(1).max(500),
	personId: z.string().uuid().nullable(),
});

@Controller("transactions")
export class TransactionsController {
	constructor(
		private readonly transactions: TransactionsService,
		private readonly splits: TransactionSplitsService,
		private readonly refunds: TransactionRefundsService,
		private readonly merchants: TransactionMerchantsService,
		private readonly transfers: TransactionTransfersService,
	) {}

	@Get()
	async list(@CurrentUser() user: { id: string }, @Query() query: unknown) {
		const parsed = listQuery.safeParse(query);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		const { accountId, categoryId, countedIn, grouped, pending, search, ...rest } = parsed.data;
		return this.transactions.list(user.id, {
			...rest,
			search: search || undefined,
			accountIds: accountId,
			categoryIds: categoryId,
			countedInIds: countedIn,
			isGrouped: grouped === undefined ? undefined : grouped === "true",
			pending: pending === undefined ? undefined : pending === "true",
		});
	}

	// Declared before ":id" so Nest does not read "bulk-categorize" as an id.
	@Patch("bulk-categorize")
	async bulkCategorize(@CurrentUser() user: { id: string }, @Body() body: unknown) {
		const parsed = bulkBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return {
			data: await this.transactions.bulkCategorize(
				user.id,
				parsed.data.transactionIds,
				parsed.data.categoryId,
			),
		};
	}

	@Patch("bulk-group")
	async bulkGroup(@CurrentUser() user: { id: string }, @Body() body: unknown) {
		const parsed = bulkGroupBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return {
			data: await this.transactions.bulkGroup(
				user.id,
				parsed.data.transactionIds,
				parsed.data.groupId,
			),
		};
	}

	@Patch("bulk-person")
	async bulkPerson(@CurrentUser() user: { id: string }, @Body() body: unknown) {
		const parsed = bulkPersonBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return {
			data: await this.transactions.bulkPerson(
				user.id,
				parsed.data.transactionIds,
				parsed.data.personId,
			),
		};
	}

	@Get("merchants")
	async merchantList(@CurrentUser() user: { id: string }) {
		return { data: await this.merchants.list(user.id) };
	}

	@Get(":id")
	async get(@CurrentUser() user: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.transactions.get(user.id, id) };
	}

	@Post()
	async create(@CurrentUser() user: { id: string }, @Body() body: unknown) {
		const parsed = createBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return { data: await this.transactions.create(user.id, parsed.data) };
	}

	@Patch(":id")
	async update(
		@CurrentUser() user: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const parsed = updateBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return { data: await this.transactions.update(user.id, id, parsed.data) };
	}

	@Put(":id/split")
	async split(
		@CurrentUser() user: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const parsed = splitBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		const parentId = await this.splits.split(user.id, id, parsed.data.parts);
		return { data: await this.transactions.get(user.id, parentId) };
	}

	@Delete(":id/split")
	async unsplit(@CurrentUser() user: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		const parentId = await this.splits.unsplit(user.id, id);
		return { data: await this.transactions.get(user.id, parentId) };
	}

	@Get(":id/refund-candidates")
	async refundCandidates(
		@CurrentUser() user: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
	) {
		const ids = await this.refunds.candidateIds(user.id, id);
		return { data: await this.transactions.itemsByIds(user.id, ids) };
	}

	@Put(":id/refund")
	async linkRefund(
		@CurrentUser() user: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const parsed = refundBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		await this.refunds.link(user.id, id, parsed.data.originalId);
		return { data: await this.transactions.get(user.id, id) };
	}

	@Get(":id/transfer-candidates")
	async transferCandidates(
		@CurrentUser() user: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
	) {
		const ids = await this.transfers.candidateIds(user.id, id);
		return { data: await this.transactions.itemsByIds(user.id, ids) };
	}

	@Post(":id/link-transfer")
	async linkTransfer(
		@CurrentUser() user: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const parsed = transferBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		await this.transfers.link(user.id, id, parsed.data.otherId);
		return { data: await this.transactions.get(user.id, id) };
	}

	@Delete(":id/refund")
	async unlinkRefund(@CurrentUser() user: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		await this.refunds.unlink(user.id, id);
		return { data: await this.transactions.get(user.id, id) };
	}

	@Delete(":id")
	async remove(@CurrentUser() user: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.transactions.remove(user.id, id) };
	}
}
