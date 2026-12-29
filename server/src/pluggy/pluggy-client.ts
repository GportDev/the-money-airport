import { Inject, Injectable } from "@nestjs/common";
import type { PluggyCredentials } from "./pluggy.types";
import {
	accountsAnswer,
	itemAnswer,
	type PluggyAccount,
	type PluggyItem,
	parseAnswer,
	signInAnswer,
} from "./pluggy-answers";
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
