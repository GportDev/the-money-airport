export type HouseholdPerson = {
	id: string;
	name: string;
	/** The person that stands for the login using the app. */
	isYou: boolean;
	/** The person that stands for the User whose books these are. */
	isOwner: boolean;
	hasLogin: boolean;
	/** Transactions marked to them; each part of a split counts as one. */
	transactionCount: number;
};

export type Household = { people: HouseholdPerson[] };
