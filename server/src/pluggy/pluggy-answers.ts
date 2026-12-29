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
	lastUpdatedAt: z.string().nullish(),
	consentExpiresAt: z.string().nullish(),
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
	bankData: z
		.object({
			automaticallyInvestedBalance: z.number().nullish(),
			hasReservedBalance: z.boolean().nullish(),
			/** Caixinhas: money set aside, which the balance does not hold. */
			reservedBalances: z
				.array(
					z.object({
						availableAmounts: z.array(z.object({ amount: z.number(), currencyCode: z.string() })),
					}),
				)
				.nullish(),
		})
		.nullish(),
	creditData: z
		.object({
			creditLimit: z.number().nullish(),
			availableCreditLimit: z.number().nullish(),
			balanceDueDate: z.string().nullish(),
		})
		.nullish(),
});

export const accountsAnswer = z.object({ results: z.array(account) });

const pluggyTransaction = z.object({
	id: z.string(),
	description: z.string(),
	amount: z.number(),
	amountInAccountCurrency: z.number().nullish(),
	currencyCode: z.string().nullish(),
	date: z.string(),
	type: z.enum(["DEBIT", "CREDIT"]),
	status: z.string().nullish(),
	categoryId: z.string().nullish(),
	operationType: z.string().nullish(),
	operationTypeAdditionalInfo: z.string().nullish(),
	merchant: z.object({ name: z.string().nullish() }).nullish(),
	creditCardMetadata: z
		.object({
			installmentNumber: z.number().int().nullish(),
			totalInstallments: z.number().int().nullish(),
			purchaseDate: z.string().nullish(),
		})
		.nullish(),
});

export const transactionsAnswer = z.object({
	results: z.array(pluggyTransaction),
	/** The query of the next page; null on the last one. */
	next: z.string().nullish(),
});

const bill = z.object({
	dueDate: z.string(),
	billClosingDate: z.string().nullish(),
	totalAmount: z.number(),
	minimumPaymentAmount: z.number().nullish(),
});

export const billsAnswer = z.object({ results: z.array(bill) });

const investment = z.object({
	/** After fees and taxes; `amount` is before them. */
	balance: z.number(),
	amount: z.number().nullish(),
	status: z.string().nullish(),
	currencyCode: z.string(),
});

export const investmentsAnswer = z.object({
	results: z.array(investment),
	next: z.string().nullish(),
});

export type PluggyItem = z.infer<typeof itemAnswer>;
export type PluggyAccount = z.infer<typeof account>;
export type PluggyBill = z.infer<typeof bill>;
export type PluggyInvestment = z.infer<typeof investment>;
export type PluggyTransaction = z.infer<typeof pluggyTransaction>;

export function parseAnswer<T>(schema: z.ZodType<T>, body: unknown): T {
	const parsed = schema.safeParse(body);
	if (!parsed.success) throw new PluggyError("UNEXPECTED_ANSWER");
	return parsed.data;
}
