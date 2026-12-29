import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	Param,
	ParseUUIDPipe,
	Post,
	Put,
} from "@nestjs/common";
import { z } from "zod";
import { CurrentUser } from "../auth/current-user.decorator";
import { PluggyConnectionsService } from "./pluggy-connections.service";
import { rethrowForUser } from "./pluggy-error";
import { PluggyRenewalService } from "./pluggy-renewal.service";
import { PluggySyncService } from "./pluggy-sync.service";

const MAX_KEY_LENGTH = 200;
const MAX_BANK_NAME_LENGTH = 60;

const credentials = z.object(
	{
		clientId: requiredText("Client ID", MAX_KEY_LENGTH),
		clientSecret: requiredText("Client Secret", MAX_KEY_LENGTH),
	},
	"Enter your Pluggy Client ID and Client Secret.",
);
const itemId = z
	.string("Enter the Item ID.")
	.trim()
	.toLowerCase()
	.pipe(z.uuid("That is not an Item ID. Copy it from API access in Passport."));
const bankName = requiredText("Bank name", MAX_BANK_NAME_LENGTH);
const findBody = z.object({
	itemId,
	bankName: bankName.optional(),
	credentials: credentials.optional(),
});
const connectBody = findBody.extend({
	bankName,
	accountIds: z.array(z.string().min(1)).min(1, "Add at least one account."),
});

const renewBody = z.object({
	itemId,
	choices: z.record(z.uuid(), z.string().min(1).nullable()).optional(),
});

@Controller("pluggy")
export class PluggyController {
	constructor(
		private readonly connections: PluggyConnectionsService,
		private readonly renewal: PluggyRenewalService,
		private readonly sync: PluggySyncService,
	) {}

	@Get()
	async status(@CurrentUser() user: { id: string }) {
		return { data: await this.connections.status(user.id) };
	}

	@Put("credentials")
	async replaceCredentials(@CurrentUser() user: { id: string }, @Body() body: unknown) {
		const input = parse(credentials, body);
		return {
			data: await this.connections.replaceCredentials(user.id, input).catch(rethrowForUser),
		};
	}

	@Post("find")
	@HttpCode(200)
	async find(@CurrentUser() user: { id: string }, @Body() body: unknown) {
		const input = parse(findBody, body);
		return { data: await this.connections.find(user.id, input).catch(rethrowForUser) };
	}

	@Post("connections")
	async connect(@CurrentUser() user: { id: string }, @Body() body: unknown) {
		const input = parse(connectBody, body);
		return { data: await this.connections.connect(user.id, input).catch(rethrowForUser) };
	}

	@Post("sync-all")
	@HttpCode(200)
	async syncAll(@CurrentUser() user: { id: string }) {
		return { data: await this.sync.syncAll(user.id) };
	}

	@Post("check")
	@HttpCode(200)
	async check(@CurrentUser() user: { id: string }) {
		return { data: await this.sync.check(user.id) };
	}

	@Post("connections/:id/renew")
	@HttpCode(200)
	async renew(
		@CurrentUser() user: { id: string },
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const input = parse(renewBody, body);
		return { data: await this.renewal.renew(user.id, id, input).catch(rethrowForUser) };
	}

	@Post("connections/:id/sync")
	@HttpCode(200)
	async syncOne(@CurrentUser() user: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.sync.sync(user.id, id).catch(rethrowForUser) };
	}

	@Delete("connections/:id")
	async disconnect(@CurrentUser() user: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.connections.disconnect(user.id, id) };
	}

	@Post("connections/:id/reconnect")
	@HttpCode(200)
	async reconnect(@CurrentUser() user: { id: string }, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.connections.reconnect(user.id, id).catch(rethrowForUser) };
	}
}

function requiredText(label: string, max: number) {
	return z
		.string(`${label} is required.`)
		.trim()
		.min(1, `${label} is required.`)
		.max(max, `${label} can have up to ${max} characters.`);
}

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
	const parsed = schema.safeParse(body);
	if (!parsed.success) {
		throw new BadRequestException(parsed.error.issues[0]?.message ?? "Check what you entered.");
	}
	return parsed.data;
}
