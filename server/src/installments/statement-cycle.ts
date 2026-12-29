import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { bankAccount } from "../db/schema/bank-account";
import { closeDayOf } from "../forecast/close-day";
import { latestStatement } from "../liabilities/liability-details";
import type { StatementCycle } from "./parcela-schedule";

type Card = Pick<
	typeof bankAccount.$inferSelect,
	"id" | "userId" | "statementCloseDay" | "paymentDueDay"
>;

/** When the card's billing periods close, the way the projection sees it. */
export async function statementCycle(db: PostgresJsDatabase, card: Card): Promise<StatementCycle> {
	const latest = await latestStatement(db, card.userId, card.id);
	const closeDay = closeDayOf({
		closeDay: card.statementCloseDay,
		dueDay: card.paymentDueDay,
		latestStatement: latest,
	});
	return { closeDay, latest };
}
