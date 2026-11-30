import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { isInCashPlan } from "../accounts/accounts.types";
import { DATABASE } from "../db/db.module";
import { bankAccount } from "../db/schema/bank-account";
import { FxService } from "../fx/fx.service";
import { SettingsService } from "../settings/settings.service";
import type { OneOffDto } from "./forecast.types";
import { ForecastSectionsService } from "./forecast-sections.service";
import { OneOffsService } from "./one-offs.service";
import { receiveFor } from "./remittance";

export type RemittanceInput = {
	currency: string;
	/** Base cents to send. */
	send: number;
	sendDate: string;
	arrivalDate: string;
};

/** Plans a transfer from Base Operating cash to another currency's: Money out, then Money in. */
@Injectable()
export class RemittancesService {
	constructor(
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly settings: SettingsService,
		private readonly fx: FxService,
		private readonly sections: ForecastSectionsService,
		private readonly oneOffs: OneOffsService,
	) {}

	async plan(userId: string, input: RemittanceInput): Promise<OneOffDto[]> {
		const settings = await this.settings.get(userId);
		if (input.currency === settings.currency) {
			throw new BadRequestException("A transfer goes to another currency than Base");
		}
		if (input.arrivalDate < input.sendDate) {
			throw new BadRequestException("The Money cannot arrive before it is sent");
		}
		const into = await this.operatingAccountIn(userId, input.currency);
		const rate = await this.fx.rateFor(settings.currency, input.currency);
		if (!rate) throw new BadRequestException(`No exchange rate into ${input.currency}`);
		const { outSection, inSection } = await this.transferSections(userId);
		const cost = { fixedFee: settings.remittanceFixedFee, feeBps: settings.remittanceFeeBps };
		const out = await this.oneOffs.create(userId, {
			sectionId: outSection,
			name: `Send to ${input.currency}`,
			date: input.sendDate,
			amount: -input.send,
		});
		const arrival = await this.oneOffs.create(userId, {
			sectionId: inSection,
			name: `Transfer from ${settings.currency}`,
			date: input.arrivalDate,
			amount: receiveFor(input.send, rate, cost),
			bankAccountId: into,
		});
		return [out, arrival];
	}

	private async operatingAccountIn(userId: string, currency: string) {
		const accounts = await this.db
			.select()
			.from(bankAccount)
			.where(and(eq(bankAccount.userId, userId), eq(bankAccount.isoCurrencyCode, currency)))
			.orderBy(asc(bankAccount.createdAt));
		const found = accounts.find((account) => !account.isHidden && isInCashPlan(account));
		if (!found) throw new BadRequestException(`No Operating cash in ${currency}`);
		return found.id;
	}

	/** Money out sits with fixed expenses, Money in with revenue. */
	private async transferSections(userId: string) {
		const list = await this.sections.list(userId);
		const outSection = list.find((section) => section.type === "fixed_expense")?.id;
		const inSection = list.find((section) => section.type === "revenue")?.id;
		if (!outSection || !inSection) {
			throw new BadRequestException("The plan needs a revenue and a fixed expense section");
		}
		return { outSection, inSection };
	}
}
