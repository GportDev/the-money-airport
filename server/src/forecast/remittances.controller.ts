import { BadRequestException, Body, Controller, Post } from "@nestjs/common";
import { z } from "zod";
import { CurrentUser } from "../auth/current-user.decorator";
import { RemittancesService } from "./remittances.service";

type User = { id: string };

const MAX_CENTS = 100_000_000_000;

const remittanceBody = z
	.object({
		currency: z.string().regex(/^[A-Z]{3}$/),
		send: z.number().int().min(1).max(MAX_CENTS),
		sendDate: z.iso.date(),
		arrivalDate: z.iso.date(),
	})
	.strict();

@Controller("forecast/remittances")
export class RemittancesController {
	constructor(private readonly remittances: RemittancesService) {}

	@Post()
	async plan(@CurrentUser() user: User, @Body() body: unknown) {
		const parsed = remittanceBody.safeParse(body);
		if (!parsed.success) throw new BadRequestException(parsed.error.message);
		return { data: await this.remittances.plan(user.id, parsed.data) };
	}
}
