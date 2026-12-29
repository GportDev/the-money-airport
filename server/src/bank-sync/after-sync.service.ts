import { Injectable } from "@nestjs/common";
import { BalanceBackfillService } from "../accounts/balance-backfill.service";
import { OneOffsService } from "../forecast/one-offs.service";
import { FundInterestService } from "../goals/fund-interest.service";
import { RetailSyncService } from "../retail/retail-sync.service";
import { TransferPairingService } from "../transactions/transfer-pairing.service";

/** The steps that new Transactions set off, whichever bank provider brought them. */
@Injectable()
export class AfterSyncService {
	constructor(
		private readonly pairing: TransferPairingService,
		private readonly backfill: BalanceBackfillService,
		private readonly fundInterest: FundInterestService,
		private readonly oneOffs: OneOffsService,
		private readonly retail: RetailSyncService,
	) {}

	/** `estimatedAccountIds` are the BankAccounts whose past balances follow from Transactions. */
	async run(userId: string, estimatedAccountIds: string[]) {
		await this.pairing.pair(userId);
		await this.backfill.rebuild(userId, estimatedAccountIds);
		await this.fundInterest.split(userId);
		await this.oneOffs.matchAfterSync(userId);
		await this.retail.afterTransactions(userId);
	}
}
