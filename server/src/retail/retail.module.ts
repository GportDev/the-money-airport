import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { CategoriesModule } from "../categories/categories.module";
import { TransactionsModule } from "../transactions/transactions.module";
import { ChargeContextService } from "./charge-context.service";
import { ChargeMatchingService } from "./charge-matching.service";
import { ClaudeItemCategorizer, UnconfiguredItemCategorizer } from "./claude-item-categorizer";
import { FakeItemCategorizer } from "./fake-item-categorizer";
import { ItemCategoriesService } from "./item-categories.service";
import { ITEM_CATEGORIZER } from "./item-categorizer.port";
import { OrderIntakeService } from "./order-intake.service";
import { PurchasePartsService } from "./purchase-parts.service";
import { RefundLinksService } from "./refund-links.service";
import { RetailController } from "./retail.controller";
import { RetailAccountsController } from "./retail-accounts.controller";
import { RetailAccountsService } from "./retail-accounts.service";
import { RetailChargesService } from "./retail-charges.service";
import { RetailOrdersService } from "./retail-orders.service";
import { RetailSyncService } from "./retail-sync.service";

@Module({
	imports: [CategoriesModule, TransactionsModule],
	controllers: [RetailAccountsController, RetailController],
	providers: [
		{
			provide: ITEM_CATEGORIZER,
			inject: [ConfigService],
			useFactory: (config: ConfigService) => {
				// The fake wins so tests stay offline even when server/.env holds a real key.
				if (config.get<string>("ITEM_CATEGORIZER_FAKE") === "1") {
					return new FakeItemCategorizer();
				}
				const apiKey = config.get<string>("ANTHROPIC_API_KEY");
				return apiKey ? new ClaudeItemCategorizer(apiKey) : new UnconfiguredItemCategorizer();
			},
		},
		RetailAccountsService,
		OrderIntakeService,
		ItemCategoriesService,
		ChargeContextService,
		ChargeMatchingService,
		PurchasePartsService,
		RefundLinksService,
		RetailChargesService,
		RetailOrdersService,
		RetailSyncService,
	],
	exports: [RetailSyncService],
})
export class RetailModule {}
