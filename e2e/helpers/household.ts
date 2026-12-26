import { type Browser, expect, type Page } from "@playwright/test";
import { signUp } from "./auth";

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

export type NewInvite = { token: string; email: string; expiresAt: string };

export function uniqueEmail(name: string) {
	return `${name}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
}

export async function invitePerson(owner: Page, personId: string, email: string) {
	const res = await owner.request.post(`${API}/household/people/${personId}/invite`, {
		data: { email },
	});
	expect(res.status()).toBe(201);
	return ((await res.json()) as { data: NewInvite }).data;
}

export function acceptInvite(page: Page, token: string) {
	return page.request.post(`${API}/household/invites/accept`, { data: { token } });
}

/** Signs up a second login in its own browser context. */
export async function newLogin(browser: Browser, name: string, email = uniqueEmail(name)) {
	const context = await browser.newContext({ baseURL: "http://localhost:5173" });
	const page = await context.newPage();
	await signUp(page, { name, email });
	return { page, email };
}

/** Adds a person to the Owner's household and joins it with a new login. */
export async function addMember(owner: Page, browser: Browser, name: string) {
	const person = await addPerson(owner, name);
	const { page, email } = await newLogin(browser, name);
	const { token } = await invitePerson(owner, person.id, email);
	expect((await acceptInvite(page, token)).status()).toBe(200);
	return { page, email, person };
}
