import { BadRequestException, Controller, Get, Query } from "@nestjs/common";
import { z } from "zod";
import { BooksOwner } from "../auth/books-owner.decorator";
import { CurrentUser } from "../auth/current-user.decorator";
import { personParam } from "../household/person-filter";
import { DashboardService } from "./dashboard.service";

const dashboardQuery = z.object({
	month: z
		.string()
		.regex(/^\d{4}-(0[1-9]|1[0-2])$/)
		.optional(),
	netWorthRange: z.enum(["1m", "3m", "1y", "ytd"]).default("1m"),
	person: personParam,
});

@Controller("dashboard")
export class DashboardController {
	constructor(private readonly dashboard: DashboardService) {}

	@Get()
	async get(
		@BooksOwner() owner: { id: string },
		@CurrentUser() login: { id: string; name: string },
		@Query() query: unknown,
	) {
		const parsed = dashboardQuery.safeParse(query);
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.message);
		}
		const now = new Date();
		const [year, month] = parsed.data.month
			? parsed.data.month.split("-").map(Number)
			: [now.getUTCFullYear(), now.getUTCMonth() + 1];
		return {
			data: await this.dashboard.get(
				owner.id,
				login,
				year ?? now.getUTCFullYear(),
				month ?? now.getUTCMonth() + 1,
				parsed.data.netWorthRange,
				parsed.data.person,
			),
		};
	}
}
