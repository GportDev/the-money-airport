import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { householdInvite } from "../db/schema/household-invite";

const TOKEN_BYTES = 32;

export function newInviteToken() {
	return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function hashInviteToken(token: string) {
	return createHash("sha256").update(token).digest("hex");
}

export function normalizeEmail(email: string) {
	return email.trim().toLowerCase();
}

/** Neither used nor cancelled. It may have expired. */
export function isOpenInvite() {
	return and(isNull(householdInvite.acceptedAt), isNull(householdInvite.cancelledAt));
}

export function isUsableInvite() {
	return and(isOpenInvite(), gt(householdInvite.expiresAt, new Date()));
}

export async function hasUsableInvite(db: PostgresJsDatabase, email: string) {
	const [invite] = await db
		.select({ id: householdInvite.id })
		.from(householdInvite)
		.where(and(eq(householdInvite.email, normalizeEmail(email)), isUsableInvite()))
		.limit(1);
	return invite !== undefined;
}
