import { BadRequestException } from "@nestjs/common";
import { z } from "zod";
import { RETAIL_STORES } from "./stores";

const MAX_ORDERS = 100;
const MAX_ITEMS = 200;
const MAX_CHARGES = 500;
const MAX_CENTS = 100_000_000;

const isoDate = z.iso.date();
const cents = z.number().int().min(0).max(MAX_CENTS);
const key = z.string().trim().min(1).max(200);
const label = z.string().trim().min(1).max(60);

const orderItem = z
	.object({
		key,
		productId: z.string().trim().min(1).max(100).nullable(),
		title: z.string().trim().min(1).max(500),
		department: z.string().trim().min(1).max(100).nullable(),
		quantity: z.number().int().min(1).max(10_000),
		price: cents,
		tax: cents.nullable(),
		shipment: z.string().trim().min(1).max(100).nullable(),
	})
	.strict();

const order = z
	.object({
		orderNumber: z.string().trim().min(1).max(60),
		orderedOn: isoDate,
		currency: z.string().regex(/^[A-Z]{3}$/),
		total: cents,
		tax: cents.nullable(),
		shipping: cents.nullable(),
		paidOtherwise: cents,
		url: z.url({ protocol: /^https?$/ }).max(500),
		items: z.array(orderItem).max(MAX_ITEMS),
	})
	.strict()
	.refine((row) => row.paidOtherwise <= row.total, {
		path: ["paidOtherwise"],
		message: "Cannot be above the total",
	})
	.refine((row) => isUnique(row.items.map((item) => item.key)), {
		path: ["items"],
		message: "Every item needs its own key",
	});

const charge = z
	.object({
		key,
		kind: z.enum(["charge", "refund"]),
		method: z.enum(["card", "store_credit"]),
		amount: cents.min(1),
		chargedOn: isoDate,
		cardLast4: z
			.string()
			.regex(/^\d{4}$/)
			.nullable(),
		orderNumbers: z.array(z.string().trim().min(1).max(60)).min(1).max(50),
		covers: z.enum(["order", "items", "unknown"]),
		itemKeys: z.array(key).max(MAX_ITEMS),
	})
	.strict();

export const orderBatchBody = z
	.object({
		orders: z.array(order).min(1).max(MAX_ORDERS),
		charges: z.array(charge).max(MAX_CHARGES),
	})
	.strict()
	.refine((batch) => isUnique(batch.orders.map((row) => row.orderNumber)), {
		path: ["orders"],
		message: "An order can be in a batch once",
	})
	.refine((batch) => isUnique(batch.charges.map((row) => row.key)), {
		path: ["charges"],
		message: "Every charge needs its own key",
	})
	.superRefine((batch, context) => {
		const numbers = new Set(batch.orders.map((row) => row.orderNumber));
		batch.charges.forEach((row, index) => {
			if (!row.orderNumbers.some((number) => numbers.has(number))) {
				context.addIssue({
					code: "custom",
					path: ["charges", index, "orderNumbers"],
					message: "Must name an order in this batch",
				});
			}
		});
	});

export type OrderBatch = z.infer<typeof orderBatchBody>;

export const connectBody = z
	.object({
		store: z.enum(RETAIL_STORES),
		label,
		accountKey: z
			.string()
			.regex(/^[0-9a-f]{64}$/)
			.nullable(),
	})
	.strict();

export const renameBody = z.object({ label }).strict();

export const syncStateBody = z
	.object({
		state: z.enum(["syncing", "synced", "sign_in", "failed"]),
		error: z.string().trim().max(200).optional(),
	})
	.strict();

export const listOrdersQuery = z.object({
	cursor: z.string().optional(),
	limit: z.coerce.number().int().min(1).max(100).default(30),
	accountId: z.uuid().optional(),
});

export const itemBody = z.object({ categoryId: z.uuid() }).strict();

export const applyBody = z
	.object({
		transactionId: z.uuid().optional(),
		itemIds: z.array(z.uuid()).min(1).max(MAX_ITEMS).optional(),
		partId: z.uuid().optional(),
		replace: z.boolean().default(false),
	})
	.strict();

export type ApplyInput = z.infer<typeof applyBody>;

/** The error names the field, never the value: order contents stay out of messages and logs. */
export function parseBody<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
	const parsed = schema.safeParse(input);
	if (!parsed.success) {
		const issues = parsed.error.issues.map((issue) =>
			[issue.path.join("."), issue.message].filter(Boolean).join(": "),
		);
		throw new BadRequestException(issues.join("; "));
	}
	return parsed.data;
}

function isUnique(values: string[]) {
	return new Set(values).size === values.length;
}
