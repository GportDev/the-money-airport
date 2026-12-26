export type HouseholdRole = "owner" | "member";

export type PersonInviteDto = {
	email: string;
	expiresAt: string;
	isExpired: boolean;
};

export type HouseholdPersonDto = {
	id: string;
	name: string;
	/** The person that stands for the login making the request. */
	isYou: boolean;
	/** The person that stands for the User whose books these are. */
	isOwner: boolean;
	hasLogin: boolean;
	/** The email they sign in with; null without a login. */
	email: string | null;
	/** Transactions marked to them; each part of a split counts as one. */
	transactionCount: number;
	/** Their open invite. Only the Owner sees invites. */
	invite: PersonInviteDto | null;
};

export type HouseholdDto = {
	role: HouseholdRole;
	ownerName: string;
	people: HouseholdPersonDto[];
};

/** The only time the token leaves the server; the DB keeps a hash of it. */
export type NewInviteDto = { token: string; email: string; expiresAt: string };

export type InvitePreviewDto = { ownerName: string; personName: string; email: string };
