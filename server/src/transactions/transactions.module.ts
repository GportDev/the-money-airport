import { Module } from "@nestjs/common";
import { CategoriesModule } from "../categories/categories.module";
import { FxModule } from "../fx/fx.module";
import { GoalsModule } from "../goals/goals.module";
import { TransactionIngestService } from "./transaction-ingest.service";
import { TransactionMerchantsService } from "./transaction-merchants.service";
import { TransactionRefundsService } from "./transaction-refunds.service";
import { TransactionRulesController } from "./transaction-rules.controller";
import { TransactionRulesService } from "./transaction-rules.service";
import { TransactionSplitsService } from "./transaction-splits.service";
import { TransactionTransfersService } from "./transaction-transfers.service";
import { TransactionsController } from "./transactions.controller";
import { TransactionsService } from "./transactions.service";
import { TransferPairingService } from "./transfer-pairing.service";

@Module({
	imports: [CategoriesModule, FxModule, GoalsModule],
	controllers: [TransactionsController, TransactionRulesController],
	providers: [
		TransactionsService,
		TransactionIngestService,
		TransferPairingService,
		TransactionSplitsService,
		TransactionRefundsService,
		TransactionTransfersService,
		TransactionRulesService,
		TransactionMerchantsService,
	],
	exports: [
		TransactionIngestService,
		TransferPairingService,
		TransactionsService,
		TransactionRulesService,
	],
})
export class TransactionsModule {}
