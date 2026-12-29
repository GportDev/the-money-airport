import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { runSql } from "./db";
import { fakePath, writeFake } from "./fakes";
import { daysAgo } from "./snapshots";

const API = "http://localhost:3000/api";

export type RawAccount = Record<string, unknown> & { id: string };

export type RawTransaction = Record<string, unknown> & { id: string; date: string };

type FakeItem = {
	item: Record<string, unknown>;
	accounts: RawAccount[];
	transactions: Record<string, RawTransaction[]>;
	bills: Record<string, Record<string, unknown>[]>;
	investments: Record<string, unknown>[];
};

type FakeClient = {
	clientSecret: string;
	signInError?: string;
	isDown?: boolean;
	failures: { path: string; code: string }[];
	pageSize?: number;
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
			item: {
				id,
				status: "UPDATED",
				error: null,
				connector: { name: "MeuPluggy" },
				lastUpdatedAt: new Date().toISOString(),
				consentExpiresAt: "9999-12-31T00:00:00.000Z",
				...item,
			},
			accounts,
			transactions: {},
			bills: {},
			investments: [],
		};
		this.save();
		return id;
	}

	bank(itemId: string) {
		const bank = this.state.items[itemId];
		if (!bank) throw new Error("No such fake bank");
		return bank;
	}

	/** Replaces what the bank returns for one account. */
	setTransactions(accountId: string, rows: RawTransaction[]) {
		this.bankOf(accountId).transactions[accountId] = rows;
		this.save();
	}

	setBills(accountId: string, bills: Record<string, unknown>[]) {
		this.bankOf(accountId).bills[accountId] = bills;
		this.save();
	}

	setInvestments(itemId: string, rows: Record<string, unknown>[]) {
		this.bank(itemId).investments = rows;
		this.save();
	}

	private bankOf(accountId: string) {
		const bank = Object.values(this.state.items).find((entry) =>
			entry.accounts.some((account) => account.id === accountId),
		);
		if (!bank) throw new Error("No such fake account");
		return bank;
	}

	/** Gives a bank the new Item ID and new account and Transaction ids a renewal brings. */
	renewBank(itemId: string) {
		const old = this.bank(itemId);
		const newId = randomUUID();
		const accountIds = new Map(old.accounts.map((account) => [account.id, randomUUID()]));
		const idOf = (accountId: string) => accountIds.get(accountId) ?? accountId;
		this.state.items[newId] = {
			item: { ...old.item, id: newId, status: "UPDATED", error: null, consentExpiresAt: null },
			accounts: old.accounts.map((account) => ({ ...account, id: idOf(account.id) })),
			transactions: Object.fromEntries(
				Object.entries(old.transactions).map(([accountId, rows]) => [
					idOf(accountId),
					rows.map((row) => ({ ...row, id: randomUUID() })),
				]),
			),
			bills: Object.fromEntries(
				Object.entries(old.bills).map(([accountId, bills]) => [idOf(accountId), bills]),
			),
			investments: old.investments,
		};
		delete this.state.items[itemId];
		this.save();
		return newId;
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

/** A R$45.90 purchase at noon today, in Pluggy's shape: money out is a positive DEBIT. */
export function cardPurchase(fields: Record<string, unknown> = {}): RawTransaction {
	return {
		id: randomUUID(),
		description: "Padaria Central",
		amount: 45.9,
		amountInAccountCurrency: null,
		currencyCode: "BRL",
		date: noonOn(0),
		type: "DEBIT",
		status: "POSTED",
		category: null,
		categoryId: null,
		operationType: "PAGAMENTO",
		operationTypeAdditionalInfo: null,
		merchant: null,
		paymentData: null,
		creditCardMetadata: null,
		...fields,
	};
}

/** A R$500.00 Pix sent from checking today; the other side's documents are there, as Pluggy does. */
export function pixSent(fields: Record<string, unknown> = {}): RawTransaction {
	return cardPurchase({
		description: `Transferência enviada|João Fictício ${OWNER_CPF}`,
		amount: 500,
		categoryId: "05000000",
		operationType: "PIX",
		paymentData: { receiver: { documentNumber: { value: OWNER_CPF } } },
		...fields,
	});
}

/** An active CDB worth R$1,000.00 after taxes, in Pluggy's shape. */
export function investment(fields: Record<string, unknown> = {}) {
	return {
		id: randomUUID(),
		name: "CDB Fictício",
		type: "FIXED_INCOME",
		subtype: "CDB",
		status: "ACTIVE",
		balance: 1000,
		amount: 1010,
		currencyCode: "BRL",
		owner: OWNER_NAME,
		...fields,
	};
}

/** The id the app gives a bank's investments in one currency. */
export function investmentAccountId(itemId: string, currency = "BRL") {
	return `investments:${itemId}:${currency}`;
}

/** A closed R$1,850.00 bill with a R$277.50 minimum, in Pluggy's shape. */
export function cardBill(fields: {
	dueDate: string;
	billClosingDate: string | null;
	totalAmount?: number;
}) {
	const day = (date: string | null) => (date ? `${date}T00:00:00.000Z` : null);
	return {
		id: randomUUID(),
		totalAmount: 1850,
		totalAmountCurrencyCode: "BRL",
		minimumPaymentAmount: 277.5,
		allowsInstallments: true,
		financeCharges: [],
		payments: [],
		...fields,
		dueDate: day(fields.dueDate),
		billClosingDate: day(fields.billClosingDate),
	};
}

/** Noon in Brasília, `days` ago. */
export function noonOn(days: number) {
	return `${daysAgo(days)}T15:00:00.000Z`;
}

/** Connects a bank through the API with every account it has, for tests about what comes after. */
export async function connectBank(
	page: Page,
	app: PluggyApp,
	itemId: string,
	bankName = "Nubank",
	investmentIds: string[] = [],
) {
	const res = await page.request.post(`${API}/pluggy/connections`, {
		data: {
			itemId,
			bankName,
			credentials: app.credentials,
			accountIds: [...app.bank(itemId).accounts.map((account) => account.id), ...investmentIds],
		},
	});
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: { id: string } }).data.id;
}

export async function refreshPluggy(page: Page) {
	const res = await page.request.post(`${API}/pluggy/sync-all`);
	expect(res.status()).toBe(200);
}

/** Makes the app's last look at a connection `hours` old. */
export function ageCheck(connectionId: string, hours: number) {
	if (!/^[0-9a-f-]{36}$/.test(connectionId)) throw new Error("Bad connection id");
	runSql(
		`update pluggy_connection set checked_at = now() - interval '${Math.trunc(hours)} hours' where id = '${connectionId}'`,
	);
}
