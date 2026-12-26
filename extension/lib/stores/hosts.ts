import type { StoreId } from "../types";

type StoreHosts = {
	id: StoreId;
	name: string;
	origin: string;
	/** What Chrome asks access to when the User connects the store. */
	hosts: string[];
	/** Which purchases will show up, said before connecting. */
	coverage: string;
};

export const STORES: StoreHosts[] = [
	{
		id: "amazon",
		name: "Amazon",
		origin: "https://www.amazon.com",
		hosts: ["https://*.amazon.com/*"],
		coverage: "Orders placed on Amazon. Whole Foods and Amazon store receipts are not read.",
	},
	{
		id: "walmart",
		name: "Walmart",
		origin: "https://www.walmart.com",
		hosts: ["https://*.walmart.com/*"],
		coverage:
			"Online orders, and store purchases paid with a card saved in the account or with Walmart Pay.",
	},
	{
		id: "sams_club",
		name: "Sam's Club",
		origin: "https://www.samsclub.com",
		hosts: ["https://*.samsclub.com/*"],
		coverage:
			"Online orders and club purchases listed on the site. App-only receipts are not read.",
	},
];

export function storeHosts(id: StoreId) {
	const store = STORES.find((item) => item.id === id);
	if (!store) {
		throw new Error(`Unknown store ${id}`);
	}
	return store;
}
