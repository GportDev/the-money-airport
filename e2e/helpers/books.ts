import { type APIResponse, expect, type Page } from "@playwright/test";

const API = "http://localhost:3000/api";

export type Person = { id: string; name: string };

export type BookTransaction = {
	id: string;
	name: string;
	merchantName: string | null;
	amount: number;
	pending: boolean;
	person: Person | null;
	category: { id: string; name: string } | null;
	group: { id: string; name: string } | null;
	split: { parts: { id: string; amount: number; person: Person | null }[] } | null;
};

export function todayUtc() {
	return new Date().toISOString().slice(0, 10);
}

export async function dataOf<T>(res: APIResponse, status = 200) {
	expect(res.status()).toBe(status);
	return ((await res.json()) as { data: T }).data;
}

export async function categoryId(page: Page, name: string) {
	const rows = await dataOf<{ id: string; name: string }[]>(
		await page.request.get(`${API}/categories`),
	);
	const found = rows.find((row) => row.name === name);
	if (!found) throw new Error(`No category ${name}`);
	return found.id;
}

export async function createAccount(
	page: Page,
	input: { name: string; type?: string; displayGroup?: string; currentBalance?: number },
) {
	const created = await dataOf<{ id: string }>(
		await page.request.post(`${API}/accounts`, {
			data: { type: "checking", displayGroup: "cash", currentBalance: 0, ...input },
		}),
		201,
	);
	return created.id;
}

export async function addTransaction(
	page: Page,
	input: {
		name: string;
		amount: number;
		category?: string;
		date?: string;
		bankAccountId?: string;
		personId?: string | null;
	},
) {
	const { category = "Groceries", ...rest } = input;
	const created = await dataOf<BookTransaction>(
		await page.request.post(`${API}/transactions`, {
			data: { date: todayUtc(), ...rest, categoryId: await categoryId(page, category) },
		}),
		201,
	);
	return created.id;
}

export function editTransaction(page: Page, id: string, data: Record<string, unknown>) {
	return page.request.patch(`${API}/transactions/${id}`, { data });
}

export async function getTransaction(page: Page, id: string) {
	return dataOf<BookTransaction>(await page.request.get(`${API}/transactions/${id}`));
}

export async function listTransactions(page: Page, query = "") {
	return dataOf<BookTransaction[]>(await page.request.get(`${API}/transactions?limit=200${query}`));
}

export async function transactionNamed(page: Page, name: string) {
	const found = (await listTransactions(page)).find(
		(row) => (row.merchantName ?? row.name) === name,
	);
	if (!found) throw new Error(`No Transaction ${name}`);
	return found;
}

export async function connectFakeBank(page: Page) {
	await page.request.post(`${API}/plaid/create-link-token`);
	const { item } = await dataOf<{ item: { id: string } }>(
		await page.request.post(`${API}/plaid/exchange-token`, {
			data: { publicToken: "public-sandbox-fake" },
		}),
	);
	return item.id;
}
