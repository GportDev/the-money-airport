import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { installmentPlan } from "../db/schema/installment-plan";
import { transaction } from "../db/schema/transaction";
import { lastInstallmentMonth } from "../forecast/installments";
import { currentNumber, leftAfter } from "./installment-schedule";
import type { InstallmentPlanDto } from "./installments.types";

/**
 * The User's installment plans with their purchase, optionally for one card.
 * CONVENTION-DEVIATION: a plain query function, like `liabilityDetails`, so the projection and
 * the Transactions feed can read plans without importing the installments module.
 */
export async function installmentPlans(
	db: PostgresJsDatabase,
	userId: string,
	bankAccountId?: string,
) {
	return db
		.select({ plan: installmentPlan, tx: transaction })
		.from(installmentPlan)
		.innerJoin(transaction, eq(installmentPlan.transactionId, transaction.id))
		.where(
			and(
				eq(installmentPlan.userId, userId),
				bankAccountId ? eq(installmentPlan.bankAccountId, bankAccountId) : undefined,
			),
		);
}

type PlanRow = Awaited<ReturnType<typeof installmentPlans>>[number];

export function planDto({ plan, tx }: PlanRow, today: string): InstallmentPlanDto {
	const shape = {
		count: plan.count,
		firstMonth: plan.firstMonth,
		installmentAmount: plan.installmentAmount,
		total: Math.abs(tx.amount),
	};
	const month = today.slice(0, 7);
	return {
		transactionId: plan.transactionId,
		bankAccountId: plan.bankAccountId,
		name: tx.merchantName ?? tx.name,
		...shape,
		lastMonth: lastInstallmentMonth(shape),
		number: currentNumber(shape, month),
		left: leftAfter(shape, month),
		isoCurrencyCode: tx.isoCurrencyCode,
	};
}
