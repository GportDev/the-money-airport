/**
 * One call to Pluggy's API. The port sits this low so the fake answers in Pluggy's own shape and
 * tests cover the parsing, the paging, and the errors.
 */
export type PluggyTransport = {
	/** Resolves with the JSON body, or throws a PluggyError. */
	signIn: (clientId: string, clientSecret: string) => Promise<unknown>;
	get: (apiKey: string, path: string) => Promise<unknown>;
};

export const PLUGGY_TRANSPORT = "PLUGGY_TRANSPORT";
