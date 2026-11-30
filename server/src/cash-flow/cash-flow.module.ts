import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module";
import { FxModule } from "../fx/fx.module";
import { CashFlowService } from "./cash-flow.service";

@Module({
	imports: [AccountsModule, FxModule],
	providers: [CashFlowService],
	exports: [CashFlowService],
})
export class CashFlowModule {}
