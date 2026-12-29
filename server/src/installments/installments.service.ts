import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { bankAccount } from "../db/schema/bank-account";
import { installmentPlan } from "../db/schema/installment-plan";
import { transaction } from "../db/schema/transaction";
import { todayIso } from "../forecast/dates";
import { installmentPlans, planDto } from "./installment-plans";
import type { InstallmentPlanDto, InstallmentPlanInput } from "./installments.types";
import { cardParcelas, parcelaDto } from "./parcelas";
import { statementCycle } from "./statement-cycle";

@Injectable()
export class InstallmentsService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	async set(
		userId: string,
		transactionId: string,
		input: InstallmentPlanInput,
	): Promise<InstallmentPlanDto> {
		const purchase = await this.cardPurchase(userId, transactionId);
		const values = {
			count: input.count,
			firstMonth: input.firstMonth,
			installmentAmount:
				input.installmentAmount ?? Math.round(Math.abs(purchase.amount) / input.count),
			updatedAt: new Date(),
		};
		await this.db
			.insert(installmentPlan)
			.values({ userId, transactionId, bankAccountId: purchase.bankAccountId, ...values })
			.onConflictDoUpdate({ target: installmentPlan.transactionId, set: values });
		return this.forTransactionOrThrow(userId, transactionId);
	}

	async remove(userId: string, transactionId: string) {
		const removed = await this.db
			.delete(installmentPlan)
			.where(
				and(eq(installmentPlan.userId, userId), eq(installmentPlan.transactionId, transactionId)),
			)
			.returning({ id: installmentPlan.id });
		if (removed.length === 0) throw new NotFoundException("Installment plan not found");
		return { success: true };
	}

	async forAccount(userId: string, bankAccountId: string): Promise<InstallmentPlanDto[]> {
		const [account] = await this.db
			.select()
			.from(bankAccount)
			.where(and(eq(bankAccount.id, bankAccountId), eq(bankAccount.userId, userId)));
		if (!account) throw new NotFoundException("BankAccount not found");
		const today = todayIso();
		const plans = (await installmentPlans(this.db, userId, bankAccountId))
			.map((row) => planDto(row, today))
			.filter((plan) => plan.left > 0 || plan.number < plan.count);
		const cycle = await statementCycle(this.db, account);
		const parcelas = await cardParcelas(this.db, userId, bankAccountId, cycle);
		return [...plans, ...parcelas.map((parcela) => parcelaDto(parcela, bankAccountId))];
	}

	private async forTransactionOrThrow(userId: string, transactionId: string) {
		const rows = await installmentPlans(this.db, userId);
		const row = rows.find((entry) => entry.plan.transactionId === transactionId);
		if (!row) throw new NotFoundException("Installment plan not found");
		return planDto(row, todayIso());
	}

	/** Only a purchase (money out) on one of the User's credit cards can be paid in installments. */
	private async cardPurchase(userId: string, transactionId: string) {
		const [row] = await this.db
			.select({ tx: transaction, group: bankAccount.displayGroup })
			.from(transaction)
			.leftJoin(bankAccount, eq(transaction.bankAccountId, bankAccount.id))
			.where(and(eq(transaction.id, transactionId), eq(transaction.userId, userId)));
		if (!row) throw new NotFoundException("Transaction not found");
		if (row.group !== "credit" || !row.tx.bankAccountId) {
			throw new BadRequestException("Only card purchases can be paid in installments");
		}
		if (row.tx.amount >= 0) {
			throw new BadRequestException("Only a purchase can be paid in installments");
		}
		if (row.tx.parcelaNumber !== null) {
			throw new BadRequestException("The bank already bills this purchase in installments");
		}
		return { amount: row.tx.amount, bankAccountId: row.tx.bankAccountId };
	}
}
