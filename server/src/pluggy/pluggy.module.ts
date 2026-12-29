import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AccountsModule } from "../accounts/accounts.module";
import { BankSyncModule } from "../bank-sync/bank-sync.module";
import { FxModule } from "../fx/fx.module";
import { LiabilitiesModule } from "../liabilities/liabilities.module";
import { TransactionsModule } from "../transactions/transactions.module";
import { FakePluggy } from "./fake-pluggy";
import { PluggyController } from "./pluggy.controller";
import { PluggyAccountsService } from "./pluggy-accounts.service";
import { PluggyBalancesService } from "./pluggy-balances.service";
import { PluggyCardBillsService } from "./pluggy-card-bills.service";
import { PluggyClient } from "./pluggy-client";
import { PluggyConnectionsService } from "./pluggy-connections.service";
import { PluggyCredentialsService } from "./pluggy-credentials.service";
import { PluggyRenewalService } from "./pluggy-renewal.service";
import { PluggySyncService } from "./pluggy-sync.service";
import { PluggyTransactionsService } from "./pluggy-transactions.service";
import { PLUGGY_TRANSPORT } from "./pluggy-transport.port";
import { RealPluggy } from "./real-pluggy";

@Module({
	imports: [AccountsModule, BankSyncModule, FxModule, LiabilitiesModule, TransactionsModule],
	controllers: [PluggyController],
	providers: [
		{
			provide: PLUGGY_TRANSPORT,
			inject: [ConfigService],
			useFactory: (config: ConfigService) =>
				config.get<string>("PLUGGY_FAKE") === "1"
					? new FakePluggy(config.getOrThrow<string>("FAKE_DATA_DIR"))
					: new RealPluggy(),
		},
		PluggyClient,
		PluggyCredentialsService,
		PluggyAccountsService,
		PluggyBalancesService,
		PluggyCardBillsService,
		PluggyTransactionsService,
		PluggySyncService,
		PluggyRenewalService,
		PluggyConnectionsService,
	],
})
export class PluggyModule {}
