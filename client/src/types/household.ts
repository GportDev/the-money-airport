export type HouseholdPerson = {
	id: string;
	name: string;
	/** The person that stands for the login using the app. */
	isYou: boolean;
	/** The person that stands for the User whose books these are. */
	isOwner: boolean;
	hasLogin: boolean;
};

export type Household = { people: HouseholdPerson[] };
