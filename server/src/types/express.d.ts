declare global {
	namespace Express {
		interface Request {
			/** The login making the request. */
			user?: {
				id: string;
				name: string;
				email: string;
			};
			/** The User whose books the login works in. */
			booksOwner?: { id: string };
		}
	}
}

export {};
