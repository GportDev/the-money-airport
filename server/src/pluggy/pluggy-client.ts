import { Inject, Injectable } from "@nestjs/common";
import type { PluggyCredentials } from "./pluggy.types";
import {
	accountsAnswer,
	billsAnswer,
	itemAnswer,
	type PluggyAccount,
	type PluggyBill,
	type PluggyItem,
	type PluggyTransaction,
	type PluggyTransactionsPage,
	parseAnswer,
	signInAnswer,
	transactionsAnswer,
} from "./pluggy-answers";
import { PluggyError } from "./pluggy-error";
import { PLUGGY_TRANSPORT, type PluggyTransport } from "./pluggy-transport.port";

/** Reads one User's data; Pluggy's key inside lasts two hours. */
export class PluggySession {
	constructor(
		private readonly transport: PluggyTransport,
		private readonly apiKey: string,
	) {}

	async item(itemId: string): Promise<PluggyItem> {
		return parseAnswer(itemAnswer, await this.get(`/items/${encodeURIComponent(itemId)}`));
	}

	/** Pluggy answers an unknown Item with an empty list, so read `item` first. */
	async accounts(itemId: string): Promise<PluggyAccount[]> {
		const query = new URLSearchParams({ itemId });
		return parseAnswer(accountsAnswer, await this.get(`/accounts?${query}`)).results;
	}

	/** A card's closed bills. */
	async bills(accountId: string): Promise<PluggyBill[]> {
		const query = new URLSearchParams({ accountId });
		return parseAnswer(billsAnswer, await this.get(`/bills?${query}`)).results;
	}

	/** Every page, or an error: a caller never sees half an account. */
	async transactions(accountId: string, dateFrom: string | null): Promise<PluggyTransaction[]> {
		const rows: PluggyTransaction[] = [];
		const asked = new Set<string>();
		const filters = { accountId, ...(dateFrom ? { dateFrom } : {}) };
		let query: string | null = new URLSearchParams(filters).toString();
		while (query) {
			if (asked.has(query)) throw new PluggyError("REPEATED_PAGE");
			asked.add(query);
			const page: PluggyTransactionsPage = parseAnswer(
				transactionsAnswer,
				await this.get(`/v2/transactions?${query}`),
			);
			rows.push(...page.results);
			query = page.next ? page.next.slice(page.next.indexOf("?") + 1) : null;
		}
		return rows;
	}

	private get(path: string) {
		return this.transport.get(this.apiKey, path);
	}
}

@Injectable()
export class PluggyClient {
	constructor(@Inject(PLUGGY_TRANSPORT) private readonly transport: PluggyTransport) {}

	async signIn({ clientId, clientSecret }: PluggyCredentials) {
		const body = await this.transport.signIn(clientId, clientSecret);
		return new PluggySession(this.transport, parseAnswer(signInAnswer, body).apiKey);
	}
}
