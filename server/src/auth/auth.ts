import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../db/schema/auth";
import { hasUsableInvite } from "../household/open-invites";
import { assertSignupAllowed } from "./signup-allowlist";

type AuthEnv = {
	secret: string;
	baseURL: string;
	clientUrl: string;
	allowedEmails: string[];
	isEmailSignUpDisabled: boolean;
	googleClientId?: string;
	googleClientSecret?: string;
	onUserCreated?: (user: { id: string; email: string; name: string }) => Promise<void>;
};

export function createAuth(db: PostgresJsDatabase, env: AuthEnv) {
	const google =
		env.googleClientId && env.googleClientSecret
			? {
					google: {
						clientId: env.googleClientId,
						clientSecret: env.googleClientSecret,
					},
				}
			: undefined;

	return betterAuth({
		database: drizzleAdapter(db, { provider: "pg", schema }),
		secret: env.secret,
		baseURL: env.baseURL,
		trustedOrigins: [env.clientUrl],
		emailAndPassword: {
			enabled: true,
			disableSignUp: env.isEmailSignUpDisabled,
			minPasswordLength: 8,
			sendResetPassword: async () => {
				// Mail delivery is out of scope for this phase.
			},
		},
		socialProviders: google,
		databaseHooks: {
			user: {
				create: {
					before: async (user) => {
						await assertSignupAllowed(user.email, env.allowedEmails, (email) =>
							hasUsableInvite(db, email),
						);
					},
					after: async (user) => {
						try {
							await env.onUserCreated?.(user);
						} catch {
							// Signup must not wait on billing.
						}
					},
				},
			},
		},
		advanced: {
			defaultCookieAttributes: {
				httpOnly: true,
				sameSite: "lax",
				secure: env.baseURL.startsWith("https://"),
			},
		},
	});
}

export type Auth = ReturnType<typeof createAuth>;
