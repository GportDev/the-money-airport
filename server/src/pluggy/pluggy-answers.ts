import { z } from "zod";
import { PluggyError } from "./pluggy-error";

/**
 * Pluggy's answers, cut down to what the app keeps. Zod drops every other key here, so the CPF,
 * the owner's name, and other personal data never go further.
 */
export const signInAnswer = z.object({ apiKey: z.string().min(1) });

export const itemAnswer = z.object({
	id: z.string(),
	status: z.string(),
	error: z.object({ code: z.string() }).nullish(),
});

const account = z.object({
	id: z.string(),
	type: z.string(),
	subtype: z.string(),
	name: z.string(),
	marketingName: z.string().nullish(),
	number: z.string().nullish(),
	balance: z.number(),
	currencyCode: z.string().nullish(),
	creditData: z
		.object({
			creditLimit: z.number().nullish(),
			availableCreditLimit: z.number().nullish(),
		})
		.nullish(),
});

export const accountsAnswer = z.object({ results: z.array(account) });

export type PluggyItem = z.infer<typeof itemAnswer>;
export type PluggyAccount = z.infer<typeof account>;

export function parseAnswer<T>(schema: z.ZodType<T>, body: unknown): T {
	const parsed = schema.safeParse(body);
	if (!parsed.success) throw new PluggyError("UNEXPECTED_ANSWER");
	return parsed.data;
}
