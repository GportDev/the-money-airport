import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { fakePath, writeFake } from "./fakes";

const API = "http://localhost:3000/api";

export type RawAccount = Record<string, unknown> & { id: string };

type FakeItem = { item: Record<string, unknown>; accounts: RawAccount[] };

type FakeClient = {
	clientSecret: string;
	signInError?: string;
	isDown?: boolean;
	failures: { path: string; code: string }[];
	items: Record<string, FakeItem>;
};

/** One User's Pluggy application, as the server's fake reads it. Every id is new per test. */
export class PluggyApp {
	readonly clientId = randomUUID();
	readonly state: FakeClient = { clientSecret: randomUUID(), failures: [], items: {} };

	constructor() {
		this.save();
	}

	get credentials() {
		return { clientId: this.clientId, clientSecret: this.state.clientSecret };
	}

	/** Adds a bank and returns its Item ID. */
	addBank(accounts: RawAccount[], item: Record<string, unknown> = {}) {
		const id = randomUUID();
		this.state.items[id] = {
			item: { id, status: "UPDATED", error: null, connector: { name: "MeuPluggy" }, ...item },
			accounts,
		};
		this.save();
		return id;
	}

	bank(itemId: string) {
		const bank = this.state.items[itemId];
		if (!bank) throw new Error("No such fake bank");
		return bank;
	}

	change(edit: (state: FakeClient) => void) {
		edit(this.state);
		this.save();
	}

	requests() {
		const file = fakePath("pluggy", `${this.clientId}.log`);
		return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
	}

	private save() {
		writeFake(fakePath("pluggy", `${this.clientId}.json`), this.state);
	}
}

export const OWNER_CPF = "123.456.789-09";
export const OWNER_NAME = "Maria Fictícia";

export function checkingAccount(fields: Record<string, unknown> = {}): RawAccount {
	return {
		id: randomUUID(),
		type: "BANK",
		subtype: "CHECKING_ACCOUNT",
		name: "Conta Corrente",
		marketingName: null,
		number: "0001/7654321-8",
		balance: 51680,
		currencyCode: "BRL",
		owner: OWNER_NAME,
		taxNumber: OWNER_CPF,
		bankData: { transferNumber: "0001/7654321-8", closingBalance: 51680 },
		creditData: null,
		...fields,
	};
}

export function cardAccount(fields: Record<string, unknown> = {}): RawAccount {
	return {
		id: randomUUID(),
		type: "CREDIT",
		subtype: "CREDIT_CARD",
		name: "Cartão Platinum",
		marketingName: null,
		number: "4321",
		balance: 1850.4,
		currencyCode: "BRL",
		owner: OWNER_NAME,
		taxNumber: OWNER_CPF,
		bankData: null,
		creditData: { creditLimit: 10000, availableCreditLimit: 8149.6 },
		...fields,
	};
}

/** Connects a bank through the API with every account it has, for tests about what comes after. */
export async function connectBank(page: Page, app: PluggyApp, itemId: string, bankName = "Nubank") {
	const res = await page.request.post(`${API}/pluggy/connections`, {
		data: {
			itemId,
			bankName,
			credentials: app.credentials,
			accountIds: app.bank(itemId).accounts.map((account) => account.id),
		},
	});
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: { id: string } }).data.id;
}

export async function refreshPluggy(page: Page) {
	const res = await page.request.post(`${API}/pluggy/sync-all`);
	expect(res.status()).toBe(200);
}
