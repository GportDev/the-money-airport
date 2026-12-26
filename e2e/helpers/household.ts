import { expect, type Page } from "@playwright/test";

const API = "http://localhost:3000/api";

export type HouseholdPerson = {
	id: string;
	name: string;
	isYou: boolean;
	isOwner: boolean;
	email: string | null;
	hasLogin: boolean;
	transactionCount: number;
	invite: { email: string; expiresAt: string; isExpired: boolean } | null;
};

export type Household = {
	role: "owner" | "member";
	ownerName: string;
	people: HouseholdPerson[];
};

export async function getHousehold(page: Page) {
	const res = await page.request.get(`${API}/household`);
	expect(res.status()).toBe(200);
	return ((await res.json()) as { data: Household }).data;
}

export async function addPerson(page: Page, name: string) {
	const res = await page.request.post(`${API}/household/people`, { data: { name } });
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: HouseholdPerson }).data;
}

/** The person that stands for the logged-in User. */
export async function ownPerson(page: Page) {
	const own = (await getHousehold(page)).people.find((person) => person.isYou);
	if (!own) throw new Error("No own person");
	return own;
}
