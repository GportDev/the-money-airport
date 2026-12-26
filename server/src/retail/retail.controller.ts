import {
	Body,
	Controller,
	Get,
	HttpCode,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Query,
} from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { applyBody, itemBody, listOrdersQuery, parseBody } from "./retail.schemas";
import { RetailChargesService } from "./retail-charges.service";
import { RetailOrdersService } from "./retail-orders.service";
import { RetailSyncService } from "./retail-sync.service";

type User = { id: string };

/** Store orders and what the User does with them. */
@Controller("retail")
export class RetailController {
	constructor(
		private readonly orders: RetailOrdersService,
		private readonly charges: RetailChargesService,
		private readonly sync: RetailSyncService,
	) {}

	@Get("orders")
	async list(@CurrentUser() user: User, @Query() query: unknown) {
		return this.orders.list(user.id, parseBody(listOrdersQuery, query));
	}

	@Get("orders/:id")
	async get(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.orders.get(user.id, id) };
	}

	@Get("transactions/:id/purchase")
	async purchase(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
		return { data: await this.orders.purchaseOf(user.id, id) };
	}

	@Patch("items/:id")
	async correctItem(
		@CurrentUser() user: User,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		await this.charges.correctItem(user.id, id, parseBody(itemBody, body).categoryId);
		return { data: { success: true } };
	}

	@Post("charges/:id/apply")
	@HttpCode(200)
	async apply(
		@CurrentUser() user: User,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() body: unknown,
	) {
		await this.charges.applyByHand(user.id, id, parseBody(applyBody, body ?? {}));
		return { data: { success: true } };
	}

	@Post("charges/:id/undo")
	@HttpCode(200)
	async undo(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
		await this.charges.undo(user.id, id);
		return { data: { success: true } };
	}

	@Post("apply-all")
	@HttpCode(200)
	async applyAll(@CurrentUser() user: User) {
		return { data: await this.sync.applyAll(user.id) };
	}
}
