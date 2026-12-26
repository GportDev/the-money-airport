export type PersonInvite = {
	email: string;
	expiresAt: string;
	isExpired: boolean;
};

export type HouseholdPerson = {
	id: string;
	name: string;
	/** The person that stands for the login using the app. */
	isYou: boolean;
	/** The person that stands for the User whose books these are. */
	isOwner: boolean;
	hasLogin: boolean;
	/** The email they sign in with; null without a login. */
	email: string | null;
	/** Transactions marked to them; each part of a split counts as one. */
	transactionCount: number;
	/** Their open invite. Only the Owner sees invites. */
	invite: PersonInvite | null;
};

export type Household = {
	role: "owner" | "member";
	ownerName: string;
	people: HouseholdPerson[];
};

/** The token is only ever returned once, when the invite is made. */
export type NewInvite = { token: string; email: string; expiresAt: string };

export type InvitePreview = { ownerName: string; personName: string; email: string };
