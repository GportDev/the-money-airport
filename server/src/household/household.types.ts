export type HouseholdPersonDto = {
	id: string;
	name: string;
	/** The person that stands for the login making the request. */
	isYou: boolean;
	/** The person that stands for the User whose books these are. */
	isOwner: boolean;
	hasLogin: boolean;
};

export type HouseholdDto = { people: HouseholdPersonDto[] };
