import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { AccountsService } from "../accounts/accounts.service";
import { DATABASE } from "../db/db.module";
import { forecastRow } from "../db/schema/forecast";
import { planLinePayment } from "../db/schema/plan-line-payment";
import { monthKey, todayIso } from "../forecast/dates";
import { planLineMonth } from "../forecast/line-status.query";
import { FxService } from "../fx/fx.service";

/** The plan's lines for one month with what is paid, late, and still to come (CAP-98). */
@Injectable()
export class PlanLinesService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly accounts: AccountsService,
		private readonly fx: FxService,
	) {}

	async month(userId: string, year: number, month: number) {
		const base = await this.accounts.baseCurrency(userId);
		return planLineMonth(this.db, this.fx, {
			userId,
			base,
			month: monthKey(year, month),
			today: todayIso(),
		});
	}

	/** Mark paid: the line's month counts as paid without a Transaction. */
	async markPaid(userId: string, lineId: string, year: number, month: number) {
		await this.owned(userId, lineId);
		await this.db
			.insert(planLinePayment)
			.values({ userId, forecastRowId: lineId, year, month, paidOn: todayIso() })
			.onConflictDoNothing();
		return this.lineIn(userId, lineId, year, month);
	}

	async unmarkPaid(userId: string, lineId: string, year: number, month: number) {
		await this.owned(userId, lineId);
		await this.db
			.delete(planLinePayment)
			.where(
				and(
					eq(planLinePayment.userId, userId),
					eq(planLinePayment.forecastRowId, lineId),
					eq(planLinePayment.year, year),
					eq(planLinePayment.month, month),
				),
			);
		return this.lineIn(userId, lineId, year, month);
	}

	private async lineIn(userId: string, lineId: string, year: number, month: number) {
		const lines = await this.month(userId, year, month);
		return lines.find((line) => line.lineId === lineId) ?? null;
	}

	private async owned(userId: string, lineId: string) {
		const [found] = await this.db
			.select({ id: forecastRow.id })
			.from(forecastRow)
			.where(and(eq(forecastRow.id, lineId), eq(forecastRow.userId, userId)))
			.limit(1);
		if (!found) throw new NotFoundException("Plan line not found");
	}
}
