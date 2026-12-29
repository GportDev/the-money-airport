import { Inject, Injectable } from "@nestjs/common";
import { and, eq, gt, lte } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { isInCashPlan } from "../accounts/accounts.types";
import { DATABASE } from "../db/db.module";
import { accountBalanceSnapshot } from "../db/schema/account-balance-snapshot";
import { bankAccount } from "../db/schema/bank-account";
import { forecastOneOff, forecastRow, forecastSection } from "../db/schema/forecast";
import { goal } from "../db/schema/goal";
import { loanTerms } from "../db/schema/loan-terms";
import type { PaymentRule } from "../debt/card-payment";
import { type DebtStrategy, debtOrder } from "../debt/debt-order";
import { FxService } from "../fx/fx.service";
import { installmentPlans } from "../installments/installment-plans";
import { scheduleOf } from "../installments/installment-schedule";
import { comingParcelas, type OpenParcela } from "../installments/parcela-schedule";
import { cardParcelas } from "../installments/parcelas";
import { statementCycle } from "../installments/statement-cycle";
import {
	latestStatement,
	loanTermsDto,
	paymentsSince,
	spendSince,
} from "../liabilities/liability-details";
import { SettingsService } from "../settings/settings.service";
import { type AccountRole, historyReader, type RoleTotals } from "./balance-history";
import { countedInDebtRowIds } from "./counted-in-debt";
import { todayIso } from "./dates";
import { installmentsOf } from "./installments";
import { type LedgerScope, ledgerScope } from "./ledger-scope";
import { planLineMonth } from "./line-status.query";
import { planAmounts } from "./plan-amounts";
import {
	type CardInput,
	type CardInstallments,
	cardsMissingDueDate,
	type LoanInput,
	type PlanItem,
	type PlanRow,
	type Projection,
	planItemsFor,
	project,
	type SectionType,
} from "./projection";
import { type ThisMonthStatus, thisMonthItems } from "./this-month-items";

type Account = typeof bankAccount.$inferSelect;

type RatedAccount = { account: Account; role: AccountRole; rate: number };

/** A card or loan as the plan sees it, in Base cents. */
export type PlanLiability = {
	account: Account;
	kind: "card" | "loan";
	balance: number;
	inDebtPlan: boolean;
};

export type PlanRun = {
	today: string;
	baseCurrency: string;
	/** The run's Money: Base, or the ledger currency when the run is scoped to one. */
	currency: string;
	operatingCurrencies: string[];
	safetyBuffer: number;
	paybackDay: number | null;
	strategy: DebtStrategy;
	/** Today's balances in Base, by role. */
	current: RoleTotals;
	liabilities: PlanLiability[];
	/** In-plan liability ids, Payback order. */
	debtOrder: string[];
	/** Operating cash BankAccounts and their latest rate into Base. */
	cashAccounts: { id: string; name: string; rate: number }[];
	/** Currencies of plan accounts and lines with no rate into Base, which are left out. */
	omittedCurrencies: string[];
	/** Card ids that owe Money with no due date, so the plan projects no payment for them. */
	cardsMissingDueDate: string[];
	projection: Projection;
	/** Past balances by role, from snapshots. */
	historyOn: (date: string) => RoleTotals | null;
};

/** Loads the User's plan and balances and runs the day-by-day projection (PRD F12.14). */
@Injectable()
export class ProjectionService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly settings: SettingsService,
		private readonly fx: FxService,
	) {}

	/** `ledger` scopes the run to one Operating cash currency, in that currency's own Money. */
	async run(userId: string, through: string, ledger?: string): Promise<PlanRun> {
		const today = todayIso();
		const settings = await this.settings.get(userId);
		const rows = await this.db.select().from(bankAccount).where(eq(bankAccount.userId, userId));
		const scope = ledgerScope(rows, settings, ledger);
		const omitted = new Set<string>();
		const accounts = await this.ratedAccounts(
			rows.filter(scope.includesAccount),
			settings.currency,
			scope.isLedger,
			omitted,
		);
		const current = currentTotals(accounts);
		const fundHosts = await this.fundHosts(userId);
		const cards = await this.cards(userId, accounts, today);
		const loans = await this.loans(userId, accounts);
		const cardIds = new Set(cards.map((card) => card.id));
		const end = through > today ? through : today;
		const planRows = await this.planRows(userId, today, end, cardIds, fundHosts, scope, omitted);
		const thisMonth = await this.thisMonthStatuses(userId, scope.currency, today);
		const items = [
			...planItemsFor(planRows, today, end, today.slice(0, 7)),
			...thisMonthItems(planRows, thisMonth, today, end),
			...(await this.oneOffItems(userId, today, end, cardIds, fundHosts, scope)),
		].sort((a, b) => a.date.localeCompare(b.date));
		const liabilities = liabilitiesOf(accounts);
		const order = orderOf(liabilities, settings.debtStrategy);

		const projection = project({
			today,
			through: end,
			openingCash: current.cash,
			safetyBuffer: scope.safetyBuffer,
			cards,
			loans,
			savings: byRole(accounts, "savings").map((a) => ({
				id: a.account.id,
				balance: baseOf(a),
				apyBps: a.account.apyBps,
			})),
			debtOrder: order,
			paybackDay: settings.paybackDay,
			items,
		});
		const historyOn = historyReader(
			await this.snapshots(userId, today),
			accounts.map((a) => ({ id: a.account.id, role: a.role, rate: a.rate })),
		);
		return {
			today,
			baseCurrency: settings.currency,
			currency: scope.currency,
			operatingCurrencies: scope.operatingCurrencies,
			safetyBuffer: scope.safetyBuffer,
			paybackDay: settings.paybackDay,
			strategy: settings.debtStrategy,
			current,
			liabilities,
			debtOrder: order,
			cashAccounts: byRole(accounts, "cash").map((rated) => ({
				id: rated.account.id,
				name: rated.account.name,
				rate: rated.rate,
			})),
			omittedCurrencies: [...omitted].sort(),
			cardsMissingDueDate: cardsMissingDueDate(cards),
			projection,
			historyOn,
		};
	}

	/** BankAccounts with a plan role and a known rate into Base; 1 inside one currency's ledger. */
	private async ratedAccounts(
		rows: Account[],
		base: string,
		isLedger: boolean,
		omitted: Set<string>,
	) {
		const accounts: RatedAccount[] = [];
		for (const account of rows) {
			const role = roleOf(account);
			if (!role) continue;
			const rate = isLedger ? 1 : await this.fx.rateFor(account.isoCurrencyCode, base);
			if (rate === null) omitted.add(account.isoCurrencyCode);
			else accounts.push({ account, role, rate });
		}
		return accounts;
	}

	/** Card terms and the latest Statement, converted to Base at the latest rate. */
	private async cards(
		userId: string,
		accounts: RatedAccount[],
		today: string,
	): Promise<CardInput[]> {
		const cards: CardInput[] = [];
		const plans = await installmentPlans(this.db, userId);
		for (const rated of byRole(accounts, "card")) {
			const { account, rate } = rated;
			const latest = await latestStatement(this.db, userId, account.id);
			const toBase = (cents: number) => Math.round(cents * rate);
			cards.push({
				id: account.id,
				balance: baseOf(rated),
				aprBps: account.aprBps,
				closeDay: account.statementCloseDay,
				dueDay: account.paymentDueDay,
				// Narrowed on write by the accounts controller's enum.
				rule: account.paymentRule as PaymentRule,
				fixedPayment: account.fixedPayment === null ? null : toBase(account.fixedPayment),
				payAheadDays: account.payAheadDays,
				latestStatement: latest
					? {
							periodEnd: latest.periodEnd,
							balance: toBase(latest.statementBalance),
							minimum: latest.minimumPayment === null ? null : toBase(latest.minimumPayment),
							dueDate: latest.dueDate,
							paid: toBase(
								await paymentsSince(this.db, userId, account.id, latest.periodEnd, today),
							),
						}
					: null,
				currentPeriodSpend: latest
					? toBase(await spendSince(this.db, userId, account.id, latest.periodEnd))
					: 0,
				inDebtPlan: account.inDebtPlan,
				installments: cardInstallments(
					plans.filter((row) => row.plan.bankAccountId === account.id),
					await cardParcelas(this.db, userId, account.id, await statementCycle(this.db, account)),
					latest?.periodEnd ?? null,
					rate,
				),
			});
		}
		return cards;
	}

	/** Loans pay on schedule from Operating cash; a loan without terms is balance-only. */
	private async loans(userId: string, accounts: RatedAccount[]): Promise<LoanInput[]> {
		const terms = await this.db.select().from(loanTerms).where(eq(loanTerms.userId, userId));
		return byRole(accounts, "loan").map((rated) => {
			const { account, rate } = rated;
			const row = terms.find((entry) => entry.bankAccountId === account.id);
			const dto = row ? loanTermsDto(row, account) : null;
			const paymentDay =
				dto?.paymentDay ??
				(dto?.firstPaymentDate ? Number(dto.firstPaymentDate.slice(8, 10)) : null);
			return {
				id: account.id,
				balance: baseOf(rated),
				aprBps: account.aprBps,
				paymentDay,
				payment: dto?.scheduledPayment ? Math.round(dto.scheduledPayment * rate) : null,
				extra: Math.round((dto?.extraPayment ?? 0) * rate),
				firstPaymentDate: dto?.firstPaymentDate ?? null,
				inDebtPlan: account.inDebtPlan,
			};
		});
	}

	private async planRows(
		userId: string,
		today: string,
		through: string,
		cardIds: Set<string>,
		fundHosts: Map<string, string>,
		scope: LedgerScope,
		omitted: Set<string>,
	): Promise<PlanRow[]> {
		const rows = await this.db
			.select({ row: forecastRow, type: forecastSection.type })
			.from(forecastRow)
			.innerJoin(forecastSection, eq(forecastRow.sectionId, forecastSection.id))
			.where(eq(forecastRow.userId, userId));
		const { amounts, unconverted } = await planAmounts(this.db, this.fx, {
			userId,
			base: scope.currency,
			fromYear: Number(today.slice(0, 4)),
			toYear: Number(through.slice(0, 4)),
			lines: rows.map(({ row }) => row),
		});
		const countedInDebt = await countedInDebtRowIds(this.db, userId);
		const included = rows.filter(
			({ row }) => !countedInDebt.has(row.id) && scope.includesPayFrom(row.bankAccountId),
		);
		for (const { row } of included) {
			const line = unconverted.get(row.id);
			if (line) omitted.add(line.currency);
		}
		return included.map(({ row, type }) => ({
			id: row.id,
			name: row.name,
			// Narrowed on write by the controller's enum.
			sectionType: type as SectionType,
			dayOfMonth: row.dayOfMonth,
			cardId: row.bankAccountId && cardIds.has(row.bankAccountId) ? row.bankAccountId : null,
			savingsAccountId: row.goalId ? (fundHosts.get(row.goalId) ?? null) : null,
			amounts: amounts.get(row.id) ?? new Map(),
			installments: installmentsOf(row),
		}));
	}

	/** Each plan line's status this month, so Paid lines stop projecting (CAP-101). */
	private async thisMonthStatuses(userId: string, base: string, today: string) {
		const lines = await planLineMonth(this.db, this.fx, {
			userId,
			base,
			month: today.slice(0, 7),
			today,
		});
		return new Map<string, ThisMonthStatus>(lines.map((line) => [line.lineId, line]));
	}

	/** Only expected One-offs project; done ones are already in balances. */
	private async oneOffItems(
		userId: string,
		today: string,
		through: string,
		cardIds: Set<string>,
		fundHosts: Map<string, string>,
		scope: LedgerScope,
	): Promise<PlanItem[]> {
		const rows = await this.db
			.select()
			.from(forecastOneOff)
			.where(
				and(
					eq(forecastOneOff.userId, userId),
					eq(forecastOneOff.status, "expected"),
					gt(forecastOneOff.date, today),
					lte(forecastOneOff.date, through),
				),
			);
		return rows
			.filter((row) => scope.includesPayFrom(row.bankAccountId))
			.map((row) => ({
				kind: "one_off",
				sourceId: row.id,
				name: row.name,
				date: row.date,
				amount: row.amount,
				cardId: row.bankAccountId && cardIds.has(row.bankAccountId) ? row.bankAccountId : null,
				savingsAccountId: row.goalId ? (fundHosts.get(row.goalId) ?? null) : null,
			}));
	}

	/** Fund id → host BankAccount id. */
	private async fundHosts(userId: string) {
		const rows = await this.db
			.select({ id: goal.id, hostId: goal.hostBankAccountId })
			.from(goal)
			.where(and(eq(goal.userId, userId), eq(goal.funding, "fund")));
		return new Map(rows.flatMap((row) => (row.hostId ? [[row.id, row.hostId] as const] : [])));
	}

	private snapshots(userId: string, through: string) {
		return this.db
			.select({
				bankAccountId: accountBalanceSnapshot.bankAccountId,
				date: accountBalanceSnapshot.date,
				balance: accountBalanceSnapshot.balance,
			})
			.from(accountBalanceSnapshot)
			.where(
				and(eq(accountBalanceSnapshot.userId, userId), lte(accountBalanceSnapshot.date, through)),
			);
	}
}

/** Operating cash, cards, and loans drive the plan; other cash accounts are savings. */
function roleOf(account: Account): AccountRole | null {
	if (account.isHidden) return null;
	if (isInCashPlan(account)) return "cash";
	if (account.displayGroup === "credit") return "card";
	if (account.displayGroup === "loan") return "loan";
	if (account.displayGroup === "cash") return "savings";
	return null;
}

function baseOf(rated: RatedAccount) {
	return Math.round(rated.account.currentBalance * rated.rate);
}

function byRole(accounts: RatedAccount[], role: AccountRole) {
	return accounts.filter((rated) => rated.role === role);
}

function liabilitiesOf(accounts: RatedAccount[]): PlanLiability[] {
	return accounts.flatMap((rated) =>
		rated.role === "card" || rated.role === "loan"
			? [
					{
						account: rated.account,
						kind: rated.role,
						balance: baseOf(rated),
						inDebtPlan: rated.account.inDebtPlan,
					},
				]
			: [],
	);
}

/** In-plan liability ids in the strategy's Payback order. */
function orderOf(liabilities: PlanLiability[], strategy: DebtStrategy) {
	return debtOrder(
		liabilities
			.filter((liability) => liability.inDebtPlan)
			.map((liability) => ({
				id: liability.account.id,
				balance: liability.balance,
				aprBps: liability.account.aprBps,
				priority: liability.account.debtPriority,
			})),
		strategy,
	);
}

/**
 * Each future Statement's share of the card's installment purchases, in Base. Purchases with a plan
 * made after the latest close sit in the current period spend at their full amount until the next
 * close; a parcela the bank posted counts there on its own, so only the coming ones are added.
 */
function cardInstallments(
	plans: Awaited<ReturnType<typeof installmentPlans>>,
	parcelas: OpenParcela[],
	latestClose: string | null,
	rate: number,
): CardInstallments | undefined {
	if (plans.length === 0 && parcelas.length === 0) return undefined;
	const toBase = (cents: number) => Math.round(cents * rate);
	return {
		schedule: [
			...plans.flatMap(({ plan, tx }) => scheduleOf({ ...plan, total: Math.abs(tx.amount) })),
			...parcelas.flatMap(comingParcelas),
		].map((entry) => ({ month: entry.month, amount: toBase(entry.amount) })),
		totalInOpenPeriod: latestClose
			? plans
					.filter(({ tx }) => tx.date > latestClose)
					.reduce((sum, { tx }) => sum + toBase(Math.abs(tx.amount)), 0)
			: 0,
	};
}

function currentTotals(accounts: RatedAccount[]): RoleTotals {
	const totals: RoleTotals = { cash: 0, card: 0, savings: 0, loan: 0 };
	for (const rated of accounts) {
		totals[rated.role] += baseOf(rated);
	}
	return totals;
}
