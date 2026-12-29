import { Inject, Injectable } from "@nestjs/common";
import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { CategoriesService } from "../categories/categories.service";
import { SAVINGS_TRANSFER } from "../categories/category-defaults";
import { DATABASE } from "../db/db.module";
import { transaction } from "../db/schema/transaction";
import type { BankMark } from "./incoming-transaction";
import { pairTransfers, type TransferCandidate } from "./transfer-pairs";

const TRANSFER_PFC = ["TRANSFER_IN", "TRANSFER_OUT", "LOAN_PAYMENTS"];
const PAIRING_MARKS: BankMark[] = ["transfer", "boleto", "card_payment"];

/** Tags moves between the User's own BankAccounts, so totals skip them. */
@Injectable()
export class TransferPairingService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly categories: CategoriesService,
	) {}

	async pair(userId: string) {
		const candidates = await this.candidates(userId);
		if (candidates.length < 2) return 0;
		const lookup = await this.categories.lookup(userId);
		const savingsId = lookup.byName.get(SAVINGS_TRANSFER.toLowerCase())?.id;
		const pairs = pairTransfers(candidates).filter(
			({ out, into }) => !out.isTagged || !into.isTagged,
		);
		for (const { out, into } of pairs) {
			const isSavings =
				savingsId !== undefined && [out.categoryId, into.categoryId].includes(savingsId);
			await this.tag(
				userId,
				[out, into].filter((row) => !row.isTagged).map((row) => row.id),
				isSavings ? "savings_transfer" : "transfer",
			);
		}
		return pairs.length;
	}

	/**
	 * Plaid rows it called a transfer or loan payment and not tagged yet. Pluggy rows come tagged
	 * too: a payment a card received is a Transfer before the account that paid it syncs.
	 */
	private async candidates(userId: string): Promise<TransferCandidate[]> {
		const isUntagged = sql`cardinality(${transaction.tags}) = 0`;
		const rows = await this.db
			.select({
				id: transaction.id,
				bankAccountId: transaction.bankAccountId,
				amount: transaction.amount,
				isoCurrencyCode: transaction.isoCurrencyCode,
				date: transaction.date,
				categoryId: transaction.categoryId,
				bankMark: transaction.bankMark,
				isTagged: sql<boolean>`cardinality(${transaction.tags}) > 0`,
			})
			.from(transaction)
			.where(
				and(
					eq(transaction.userId, userId),
					eq(transaction.tagsLocked, false),
					isNotNull(transaction.bankAccountId),
					or(
						and(inArray(transaction.plaidPfcPrimary, TRANSFER_PFC), isUntagged),
						inArray(transaction.bankMark, PAIRING_MARKS),
					),
				),
			);
		// Only a BankMark is ever stored there.
		return rows.map((row) => ({ ...row, bankMark: row.bankMark as BankMark | null }));
	}

	private async tag(userId: string, ids: string[], tag: "transfer" | "savings_transfer") {
		await this.db
			.update(transaction)
			.set({ tags: [tag], updatedAt: new Date() })
			.where(and(eq(transaction.userId, userId), inArray(transaction.id, ids)));
	}
}
