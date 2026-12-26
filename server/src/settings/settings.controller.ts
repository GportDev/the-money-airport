import { BadRequestException, Body, Controller, Get, Patch } from "@nestjs/common";
import { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { CurrentUser } from "../auth/current-user.decorator";
import { DASHBOARD_WIDGET_IDS } from "./dashboard-widgets";
import { SettingsService } from "./settings.service";

const MAX_SAFETY_BUFFER = 100_000_000;

const UNOFFICIAL = new Set(["BTC", "ETH", "USDT", "USDC", "XBT", "DOGE", "SOL", "XXX", "XTS"]);

const patchBody = z
	.object({
		currency: z
			.string()
			.regex(/^[A-Z]{3}$/)
			.refine((code) => !UNOFFICIAL.has(code), "Base currency must be an official ISO code")
			.optional(),
		dashboardWidgets: z
			.array(
				z.object({
					id: z.enum(DASHBOARD_WIDGET_IDS),
					visible: z.boolean(),
					order: z.number().int().min(0),
				}),
			)
			.max(DASHBOARD_WIDGET_IDS.length)
			.optional(),
		budgetCopyForward: z.boolean().optional(),
		safetyBuffer: z.number().int().min(0).max(MAX_SAFETY_BUFFER).optional(),
		safetyBuffers: z
			.record(z.string().regex(/^[A-Z]{3}$/), z.number().int().min(0).max(MAX_SAFETY_BUFFER))
			.optional(),
		remittanceFixedFee: z.number().int().min(0).max(MAX_SAFETY_BUFFER).optional(),
		remittanceFeeBps: z.number().int().min(0).max(10_000).optional(),
		paybackDay: z.number().int().min(1).max(31).nullable().optional(),
		debtStrategy: z.enum(["avalanche", "snowball", "custom"]).optional(),
	})
	.strict();

@Controller("settings")
export class SettingsController {
	constructor(private readonly settings: SettingsService) {}

	@Get()
	async get(@BooksOwner() owner: { id: string }, @CurrentUser() login: { id: string }) {
		return { data: await this.settings.getFor(owner.id, login.id) };
	}

	@Patch()
	async update(
		@BooksOwner() owner: { id: string },
		@CurrentUser() login: { id: string },
		@Body() body: unknown,
	) {
		const parsed = patchBody.safeParse(body);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		return { data: await this.settings.updateFor(owner.id, login.id, parsed.data) };
	}
}
