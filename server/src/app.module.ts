import { join } from "node:path";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AccountsModule } from "./accounts/accounts.module";
import { AuthModule } from "./auth/auth.module";
import { BillingModule } from "./billing/billing.module";
import { BudgetsModule } from "./budgets/budgets.module";
import { CardBenefitsModule } from "./card-benefits/card-benefits.module";
import { CashFlowModule } from "./cash-flow/cash-flow.module";
import { CategoriesModule } from "./categories/categories.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { DbModule } from "./db/db.module";
import { ExportModule } from "./export/export.module";
import { ForecastModule } from "./forecast/forecast.module";
import { FxModule } from "./fx/fx.module";
import { GoalsModule } from "./goals/goals.module";
import { HealthModule } from "./health/health.module";
import { InstallmentsModule } from "./installments/installments.module";
import { InvestmentsModule } from "./investments/investments.module";
import { LiabilitiesModule } from "./liabilities/liabilities.module";
import { PlaidModule } from "./plaid/plaid.module";
import { PluggyModule } from "./pluggy/pluggy.module";
import { RecurringModule } from "./recurring/recurring.module";
import { ReportsModule } from "./reports/reports.module";
import { RetailModule } from "./retail/retail.module";
import { SettingsModule } from "./settings/settings.module";
import { StatementImportModule } from "./statement-import/statement-import.module";
import { TransactionsModule } from "./transactions/transactions.module";

@Module({
	imports: [
		ConfigModule.forRoot({
			isGlobal: true,
			envFilePath: [".env", join(__dirname, "../../../.env"), join(__dirname, "../../.env")],
		}),
		DbModule,
		AuthModule,
		BillingModule,
		HealthModule,
		FxModule,
		AccountsModule,
		PlaidModule,
		PluggyModule,
		CategoriesModule,
		TransactionsModule,
		InstallmentsModule,
		CashFlowModule,
		BudgetsModule,
		GoalsModule,
		RecurringModule,
		SettingsModule,
		DashboardModule,
		ReportsModule,
		InvestmentsModule,
		ForecastModule,
		LiabilitiesModule,
		CardBenefitsModule,
		ExportModule,
		StatementImportModule,
		RetailModule,
	],
})
export class AppModule {}
