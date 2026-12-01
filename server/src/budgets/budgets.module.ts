import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module";
import { CategoriesModule } from "../categories/categories.module";
import { FxModule } from "../fx/fx.module";
import { SettingsModule } from "../settings/settings.module";
import { BudgetsController } from "./budgets.controller";
import { BudgetsService } from "./budgets.service";
import { PlanLinesController } from "./plan-lines.controller";
import { PlanLinesService } from "./plan-lines.service";

@Module({
	imports: [AccountsModule, CategoriesModule, FxModule, SettingsModule],
	controllers: [PlanLinesController, BudgetsController],
	providers: [BudgetsService, PlanLinesService],
	exports: [BudgetsService, PlanLinesService],
})
export class BudgetsModule {}
