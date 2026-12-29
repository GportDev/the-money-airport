import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module";
import { ForecastModule } from "../forecast/forecast.module";
import { GoalsModule } from "../goals/goals.module";
import { RetailModule } from "../retail/retail.module";
import { TransactionsModule } from "../transactions/transactions.module";
import { AfterSyncService } from "./after-sync.service";

@Module({
	imports: [AccountsModule, ForecastModule, GoalsModule, RetailModule, TransactionsModule],
	providers: [AfterSyncService],
	exports: [AfterSyncService],
})
export class BankSyncModule {}
