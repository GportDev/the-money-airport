import { and, eq, ne } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { householdPerson } from "../db/schema/household-person";

/** The User whose books a login works in: the Owner of the household it joined, or itself. */
export async function booksOwnerId(db: PostgresJsDatabase, loginId: string) {
	const [membership] = await db
		.select({ ownerId: householdPerson.userId })
		.from(householdPerson)
		.where(and(eq(householdPerson.loginUserId, loginId), ne(householdPerson.userId, loginId)))
		.limit(1);
	return membership?.ownerId ?? loginId;
}

export async function hasMembers(db: PostgresJsDatabase, ownerId: string) {
	const [member] = await db
		.select({ id: householdPerson.id })
		.from(householdPerson)
		.where(and(eq(householdPerson.userId, ownerId), ne(householdPerson.loginUserId, ownerId)))
		.limit(1);
	return member !== undefined;
}
