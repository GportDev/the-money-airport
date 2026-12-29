import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FakeFxSource } from "./fake-fx-source";
import { FrankfurterSource } from "./frankfurter-source";
import { FxService } from "./fx.service";
import { FX_SOURCE } from "./fx-source.port";

@Module({
	providers: [
		{
			provide: FX_SOURCE,
			inject: [ConfigService],
			useFactory: (config: ConfigService) =>
				config.get<string>("FX_FAKE") === "1"
					? new FakeFxSource(config.getOrThrow<string>("FAKE_DATA_DIR"))
					: new FrankfurterSource(),
		},
		FxService,
	],
	exports: [FxService],
})
export class FxModule {}
