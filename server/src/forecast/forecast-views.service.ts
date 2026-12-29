import { Inject, Injectable } from "@nestjs/common";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { FxService } from "../fx/fx.service";
import { SettingsService } from "../settings/settings.service";
import type { RoleTotals } from "./balance-history";
import { monthEndOf, monthKey, monthStartOf } from "./dates";
import type { ForecastMonth, ForecastSectionFull, ForecastSummary } from "./forecast.types";
import { buildMonth } from "./forecast-month";
import { ForecastYearService } from "./forecast-year.service";
import { FIRST_LEDGER } from "./ledger-scope";
import { actualLines, netBetween } from "./month-actuals";
import type { SectionType } from "./projection";
import { type PlanRun, ProjectionService } from "./projection.service";
import { estimateRemittance } from "./remittance";

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

type Balances = { cash: number; cards: number; savings: number; loans: number };

/** Year summary and Month detail, both read from one projection run so the numbers agree. */
@Injectable()
export class ForecastViewsService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly projection: ProjectionService,
		private readonly year: ForecastYearService,
		private readonly fx: FxService,
		private readonly settings: SettingsService,
	) {}

	async summary(userId: string, year: number): Promise<ForecastSummary> {
		const run = await this.projection.run(userId, monthEndOf(year, 12));
		const yearPlan = await this.year.plan(userId, year);
		const plan = planTotals(yearPlan.sections);
		const summary: ForecastSummary = {
			baseCurrency: run.baseCurrency,
			safetyBuffer: run.safetyBuffer,
			cashFlow: {},
			operatingCash: {},
			lowPoint: {},
			shortfalls: run.projection.shortfalls.filter((entry) => entry.date.startsWith(`${year}-`)),
			creditCardTotal: {},
			savingsTotal: {},
			fixedExpensesTotal: {},
			variableExpensesTotal: {},
			debtPaymentsTotal: {},
			paybackTotal: {},
			debtTotal: {},
			projectedBalanceSeries: [],
			omittedCurrencies: [
				...new Set([...run.omittedCurrencies, ...yearPlan.omittedCurrencies]),
			].sort(),
		};
		for (const month of MONTHS) {
			summary.cashFlow[month] = plan.cashFlow(month);
			summary.fixedExpensesTotal[month] = plan.total("fixed_expense", month);
			summary.variableExpensesTotal[month] = plan.total("variable_expense", month);
			const debt = debtPaymentsIn(run, monthKey(year, month));
			summary.debtPaymentsTotal[month] = debt.scheduled + debt.payback;
			summary.paybackTotal[month] = debt.payback;
			const low = lowPointIn(run, monthKey(year, month));
			if (low) summary.lowPoint[month] = low;
			const balances = monthEndBalances(run, year, month);
			if (!balances) continue;
			summary.operatingCash[month] = balances.cash;
			summary.creditCardTotal[month] = balances.cards;
			summary.savingsTotal[month] = balances.savings;
			summary.debtTotal[month] = balances.cards + balances.loans;
			summary.projectedBalanceSeries.push({
				month,
				value: balances.cash,
				projected: monthEndOf(year, month) >= run.today,
			});
		}
		return summary;
	}

	/** One Operating cash currency's month; without `currency`, the first one (Base first). */
	async month(
		userId: string,
		year: number,
		month: number,
		currency?: string,
	): Promise<ForecastMonth> {
		const start = monthStartOf(year, month);
		const end = monthEndOf(year, month);
		const run = await this.projection.run(userId, end, currency ?? FIRST_LEDGER);
		const actualsThrough = end < run.today ? end : run.today;
		const [actuals, netAfterMonth] = await Promise.all([
			actualLines(this.db, userId, run.cashAccounts, start, actualsThrough),
			end < run.today ? netBetween(this.db, userId, run.cashAccounts, end, run.today) : 0,
		]);
		const built = buildMonth({ run, start, end, actuals, netAfterMonth });
		return { ...built, remittance: await this.remittanceFor(userId, run, built) };
	}

	/** Only another currency's ledger that goes below its buffer gets an estimate. */
	private async remittanceFor(userId: string, run: PlanRun, month: ForecastMonth) {
		const firstShort = month.series.find((point) => point.value < month.safetyBuffer);
		if (run.currency === run.baseCurrency || !firstShort) return null;
		const rate = await this.fx.rateFor(run.baseCurrency, run.currency);
		if (!rate) return null;
		const settings = await this.settings.get(userId);
		return estimateRemittance({
			short: month.safetyBuffer - month.lowPoint.value,
			rate,
			cost: { fixedFee: settings.remittanceFixedFee, feeBps: settings.remittanceFeeBps },
			firstShortDate: firstShort.date,
			today: run.today,
		});
	}
}

function monthEndBalances(run: PlanRun, year: number, month: number): Balances | null {
	const end = monthEndOf(year, month);
	if (end < run.today) return fromRoles(run.historyOn(end));
	const projected = run.projection.monthEnds.find((entry) => entry.month === monthKey(year, month));
	if (projected) {
		return projected;
	}
	return end === run.today ? fromRoles(run.current) : null;
}

function fromRoles(totals: RoleTotals | null): Balances | null {
	return totals
		? { cash: totals.cash, cards: totals.card, savings: totals.savings, loans: totals.loan }
		: null;
}

function lowPointIn(run: PlanRun, month: string) {
	let low: { date: string; value: number } | null = null;
	for (const day of run.projection.days) {
		if (day.date.startsWith(month) && (!low || day.cash < low.value)) {
			low = { date: day.date, value: day.cash };
		}
	}
	return low;
}

function debtPaymentsIn(run: PlanRun, month: string) {
	let scheduled = 0;
	let payback = 0;
	for (const entry of run.projection.liabilityMonths) {
		if (entry.month !== month) continue;
		scheduled += entry.scheduled;
		payback += entry.payback;
	}
	return { scheduled, payback };
}

/** Plan totals per section type and month, One-offs that are not cancelled included. */
function planTotals(sections: ForecastSectionFull[]) {
	function total(type: SectionType, month: number) {
		let sum = 0;
		for (const section of sections.filter((entry) => entry.type === type)) {
			sum += section.totals[month] ?? 0;
			for (const oneOff of section.oneOffs) {
				const isInMonth = Number(oneOff.date.slice(5, 7)) === month;
				if (!isInMonth || oneOff.status === "cancelled") continue;
				sum += type === "revenue" ? oneOff.amount : -oneOff.amount;
			}
		}
		return sum;
	}
	return {
		total,
		cashFlow: (month: number) =>
			total("revenue", month) -
			total("savings", month) -
			total("fixed_expense", month) -
			total("variable_expense", month),
	};
}
