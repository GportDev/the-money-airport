import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, desc, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { AccountsService } from "../accounts/accounts.service";
import { DATABASE } from "../db/db.module";
import { bankAccount } from "../db/schema/bank-account";
import { category } from "../db/schema/category";
import { forecastRow } from "../db/schema/forecast";
import { planLinePayment } from "../db/schema/plan-line-payment";
import { transaction } from "../db/schema/transaction";
import { addDays, lastDayOf, todayIso } from "../forecast/dates";
import { sectionTypeFor } from "../forecast/forecast-rows.service";
import { sectionIdFor } from "../forecast/forecast-sections.service";
import { cadenceOf, isRecurringLine, type RecurringLine } from "../forecast/recurring-line";
import { FxService } from "../fx/fx.service";
import { detectPatterns, merchantKey } from "./detection";
import type {
	CreateRecurringInput,
	RecurringCandidate,
	RecurringListItem,
	RecurringMonth,
	UpdateRecurringInput,
} from "./recurring.types";
import { daysBetween, nextOccurrence, occurrencesThrough } from "./schedule";

const isRecurring = isNotNull(forecastRow.cadence);
type AccountRef = { id: string; name: string; isoCurrencyCode: string };

/** Thirteen months, so a yearly bill shows up twice. */
const HISTORY_DAYS = 400;
const merchantOf = sql<string>`coalesce(${transaction.merchantName}, ${transaction.name})`;

@Injectable()
export class RecurringService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly accounts: AccountsService,
		private readonly fx: FxService,
	) {}

	async month(userId: string, month: string): Promise<RecurringMonth> {
		const [lines, accounts, base] = await Promise.all([
			this.db
				.select()
				.from(forecastRow)
				.where(and(eq(forecastRow.userId, userId), isRecurring))
				.orderBy(desc(forecastRow.isActive), asc(forecastRow.nextDate)),
			this.accountRefs(userId),
			this.accounts.baseCurrency(userId),
		]);
		const today = todayIso();
		const monthStart = `${month}-01`;
		const monthEnd = `${month}-${String(lastDayOf(month)).padStart(2, "0")}`;
		const rows = lines.filter(isRecurringLine);
		let remainingDue = 0;
		let paid = 0;
		for (const row of rows.filter((item) => item.isActive)) {
			const currency = currencyOf(row, accounts, base);
			const due = occurrencesThrough(row.nextDate, cadenceOf(row), monthEnd).filter(
				(date) => date >= monthStart || date < today,
			);
			remainingDue += (await this.toBase(row.recurringAmount, currency, base)) * due.length;
			if (row.lastPaidOn && row.lastPaidOn >= monthStart && row.lastPaidOn <= monthEnd) {
				paid += await this.toBase(row.recurringAmount, currency, base);
			}
		}
		return {
			month,
			baseCurrency: base,
			remainingDue,
			paid,
			items: rows.map((row) => toListItem(row, accounts, base, today)),
		};
	}

	/** The next few active items for the Dashboard widget. */
	async upcoming(userId: string, limit: number) {
		const summary = await this.month(userId, todayIso().slice(0, 7));
		return {
			remainingDue: summary.remainingDue,
			upcoming: summary.items.filter((item) => item.isActive).slice(0, limit),
		};
	}

	/** A Recurring bill is a plan line with a cadence, filed by its Category's group. */
	async create(userId: string, input: CreateRecurringInput) {
		const group = await this.assertLinks(userId, input);
		const [row] = await this.db
			.insert(forecastRow)
			.values({
				userId,
				sectionId: await sectionIdFor(this.db, userId, group),
				name: input.merchantName,
				merchantName: input.merchantName,
				merchantLogoUrl: await this.logoFor(userId, input.merchantName),
				recurringAmount: input.amount,
				cadence: input.cadence,
				nextDate: input.nextDate,
				dayOfMonth: dayOfMonthFor(input.cadence, input.nextDate),
				bankAccountId: input.bankAccountId ?? null,
				categoryId: input.categoryId ?? null,
				isActive: input.isActive ?? true,
				isManual: input.isManual ?? true,
			})
			.returning();
		if (!row || !isRecurringLine(row)) throw new Error("Could not create recurring item");
		return this.toDto(userId, row);
	}

	async update(userId: string, id: string, input: UpdateRecurringInput) {
		const row = await this.owned(userId, id);
		const { amount, ...fields } = input;
		const cadence = input.cadence ?? cadenceOf(row);
		const nextDate = input.nextDate ?? row.nextDate;
		return this.write(userId, id, {
			...fields,
			...(amount === undefined ? {} : { recurringAmount: amount }),
			dayOfMonth: dayOfMonthFor(cadence, nextDate),
		});
	}

	/**
	 * Advances the schedule one period and records the payment, so the line's month reads Paid;
	 * no Transaction is inserted.
	 */
	async markPaid(userId: string, id: string, date?: string) {
		const row = await this.owned(userId, id);
		await this.db
			.insert(planLinePayment)
			.values({
				userId,
				forecastRowId: id,
				year: Number(row.nextDate.slice(0, 4)),
				month: Number(row.nextDate.slice(5, 7)),
				paidOn: date ?? todayIso(),
			})
			.onConflictDoNothing();
		return this.write(userId, id, {
			lastPaidOn: date ?? todayIso(),
			nextDate: nextOccurrence(row.nextDate, cadenceOf(row)),
		});
	}

	async skip(userId: string, id: string) {
		const row = await this.owned(userId, id);
		return this.write(userId, id, { nextDate: nextOccurrence(row.nextDate, cadenceOf(row)) });
	}

	async remove(userId: string, id: string) {
		await this.owned(userId, id);
		await this.db
			.delete(forecastRow)
			.where(and(eq(forecastRow.id, id), eq(forecastRow.userId, userId), isRecurring));
		return { success: true };
	}

	/** Patterns in the last 13 months of outflows that no RecurringItem tracks yet. */
	async detect(userId: string): Promise<RecurringCandidate[]> {
		const today = todayIso();
		const [charges, tracked, accounts, base] = await Promise.all([
			this.db
				.select({
					merchant: merchantOf,
					merchantLogoUrl: transaction.merchantLogoUrl,
					amount: transaction.amount,
					date: transaction.date,
					bankAccountId: transaction.bankAccountId,
					categoryId: transaction.categoryId,
					isoCurrencyCode: transaction.isoCurrencyCode,
				})
				.from(transaction)
				.where(
					and(
						eq(transaction.userId, userId),
						lt(transaction.amount, 0),
						gte(transaction.date, addDays(today, -HISTORY_DAYS)),
					),
				),
			this.db
				.select({
					merchantName: forecastRow.merchantName,
					bankAccountId: forecastRow.bankAccountId,
				})
				.from(forecastRow)
				.where(and(eq(forecastRow.userId, userId), isRecurring)),
			this.accountRefs(userId),
			this.accounts.baseCurrency(userId),
		]);
		const isTracked = (merchant: string, bankAccountId: string | null) =>
			tracked.some(
				(item) =>
					merchantKey(item.merchantName ?? "") === merchantKey(merchant) &&
					(item.bankAccountId === null || item.bankAccountId === bankAccountId),
			);
		return detectPatterns(charges, today)
			.filter((pattern) => !isTracked(pattern.merchant, pattern.bankAccountId))
			.sort((a, b) => a.nextDate.localeCompare(b.nextDate))
			.map((pattern) => {
				const account = pattern.bankAccountId ? accounts.get(pattern.bankAccountId) : undefined;
				return {
					merchantName: pattern.merchant,
					merchantLogoUrl: pattern.merchantLogoUrl,
					amount: pattern.amount,
					isoCurrencyCode: account?.isoCurrencyCode ?? base,
					cadence: pattern.cadence,
					nextDate: pattern.nextDate,
					daysUntil: daysBetween(today, pattern.nextDate),
					categoryId: pattern.categoryId,
					account: account ? { id: account.id, name: account.name } : null,
				};
			});
	}

	private async write(
		userId: string,
		id: string,
		values: Partial<typeof forecastRow.$inferInsert>,
	) {
		const [row] = await this.db
			.update(forecastRow)
			.set(values)
			.where(and(eq(forecastRow.id, id), eq(forecastRow.userId, userId), isRecurring))
			.returning();
		if (!row || !isRecurringLine(row)) throw new NotFoundException("Recurring item not found");
		return this.toDto(userId, row);
	}

	private async owned(userId: string, id: string) {
		const [row] = await this.db
			.select()
			.from(forecastRow)
			.where(and(eq(forecastRow.id, id), eq(forecastRow.userId, userId), isRecurring))
			.limit(1);
		if (!row || !isRecurringLine(row)) throw new NotFoundException("Recurring item not found");
		return row;
	}

	private async toDto(userId: string, row: RecurringLine) {
		const [accounts, base] = await Promise.all([
			this.accountRefs(userId),
			this.accounts.baseCurrency(userId),
		]);
		return toListItem(row, accounts, base, todayIso());
	}

	/** Checks the BankAccount and Category are the User's; returns the plan section type. */
	private async assertLinks(userId: string, input: CreateRecurringInput) {
		if (input.bankAccountId) {
			const [found] = await this.db
				.select({ id: bankAccount.id })
				.from(bankAccount)
				.where(and(eq(bankAccount.id, input.bankAccountId), eq(bankAccount.userId, userId)))
				.limit(1);
			if (!found) throw new NotFoundException("BankAccount not found");
		}
		if (!input.categoryId) return "fixed_expense";
		const [found] = await this.db
			.select({ name: category.name, kind: category.kind, budgetGroup: category.budgetGroup })
			.from(category)
			.where(and(eq(category.id, input.categoryId), eq(category.userId, userId)))
			.limit(1);
		if (!found) throw new NotFoundException("Category not found");
		return sectionTypeFor(found);
	}

	/** The logo comes from the latest matching Transaction, never from client input. */
	private async logoFor(userId: string, merchantName: string) {
		const [row] = await this.db
			.select({ logo: transaction.merchantLogoUrl })
			.from(transaction)
			.where(
				and(
					eq(transaction.userId, userId),
					sql`lower(${merchantOf}) = ${merchantKey(merchantName)}`,
					sql`${transaction.merchantLogoUrl} is not null`,
				),
			)
			.orderBy(desc(transaction.date))
			.limit(1);
		return row?.logo ?? null;
	}

	private async accountRefs(userId: string) {
		const rows = await this.db
			.select({
				id: bankAccount.id,
				name: bankAccount.name,
				isoCurrencyCode: bankAccount.isoCurrencyCode,
			})
			.from(bankAccount)
			.where(eq(bankAccount.userId, userId));
		return new Map<string, AccountRef>(rows.map((row) => [row.id, row]));
	}

	/** Falls back to the native amount when no rate is known, rather than dropping the bill. */
	private async toBase(cents: number, from: string, base: string) {
		return (await this.fx.convert(cents, from, base)) ?? cents;
	}
}

/** Monthly and yearly bills land on their day of month; weekly ones have none. */
function dayOfMonthFor(cadence: string, nextDate: string) {
	return cadence === "weekly" ? null : Number(nextDate.slice(8, 10));
}

function currencyOf(row: RecurringLine, accounts: Map<string, AccountRef>, base: string) {
	return (row.bankAccountId ? accounts.get(row.bankAccountId)?.isoCurrencyCode : null) ?? base;
}

function toListItem(
	row: RecurringLine,
	accounts: Map<string, AccountRef>,
	base: string,
	today: string,
): RecurringListItem {
	const account = row.bankAccountId ? accounts.get(row.bankAccountId) : undefined;
	return {
		id: row.id,
		merchantName: row.merchantName,
		merchantLogoUrl: row.merchantLogoUrl,
		amount: row.recurringAmount,
		isoCurrencyCode: currencyOf(row, accounts, base),
		cadence: cadenceOf(row),
		nextDate: row.nextDate,
		daysUntil: daysBetween(today, row.nextDate),
		categoryId: row.categoryId,
		account: account ? { id: account.id, name: account.name } : null,
		lastPaidOn: row.lastPaidOn,
		isActive: row.isActive,
		isManual: row.isManual,
	};
}
