export type PluggyCredentials = { clientId: string; clientSecret: string };

export type PluggyAccountType = "checking" | "savings" | "credit" | "investment";

/** A Pluggy account in our terms: cents, and a card's balance stored as what is owed. */
export type PluggyAccountSnapshot = {
	pluggyAccountId: string;
	name: string;
	type: PluggyAccountType;
	/** Last 4 digits; the full number is never kept. */
	mask: string | null;
	currentBalance: number;
	availableBalance: number | null;
	creditLimit: number | null;
	isoCurrencyCode: string;
};

export type UnavailableAccount = { name: string; reason: string };

export type FoundAccounts = {
	/** Set when this Item ID is already connected. */
	bankName: string | null;
	accounts: Pick<
		PluggyAccountSnapshot,
		"pluggyAccountId" | "name" | "type" | "mask" | "currentBalance" | "isoCurrencyCode"
	>[];
	unavailable: UnavailableAccount[];
};

/** Empty `questions` means the connection was renewed; otherwise nothing changed yet. */
export type RenewalResult = {
	bankName: string;
	questions: {
		account: { id: string; name: string; mask: string | null };
		candidates: FoundAccounts["accounts"];
	}[];
};

export type PluggyStatusDto = {
	hasCredentials: boolean;
	connections: { id: string; bankName: string; status: string }[];
};
