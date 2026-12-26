import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Put,
} from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import {
	connectBody,
	orderBatchBody,
	parseBody,
	renameBody,
	syncStateBody,
} from "./retail.schemas";
import { RetailAccountsService } from "./retail-accounts.service";
import { RetailSyncService } from "./retail-sync.service";

type User = { id: string };

/** Store accounts, and the orders the extension sends for them. */
@Controller("retail/accounts")
export class RetailAccountsController {
	constructor(
		private readonly accounts: RetailAccountsService,
		private readonly sync: RetailSyncService,
	) {}

	@Get()
	async list(@CurrentUser() user: User) {
		return { data: await this.accounts.list(user.id) };
	}

	@Post()
	async connect(@CurrentUser() user: User, @Body() body: unknown) {
		return { data: await this.accounts.connect(user.id, parseBody(connectBody, body)) };
	}

	@Patch(":id")
	async rename(
		@CurrentUser() user: User,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const { label } = parseBody(renameBody, body);
		return { data: await this.accounts.rename(user.id, id, label) };
	}

	@Put(":id/sync-state")
	async setSyncState(
		@CurrentUser() user: User,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		const { state, error } = parseBody(syncStateBody, body);
		return { data: await this.accounts.setSyncState(user.id, id, state, error) };
	}

	@Delete(":id")
	async disconnect(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.accounts.disconnect(user.id, id) };
	}

	@Post(":id/orders")
	@HttpCode(200)
	async receive(
		@CurrentUser() user: User,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		return { data: await this.sync.receive(user.id, id, parseBody(orderBatchBody, body)) };
	}
}
