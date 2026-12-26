import { NotFoundException } from "@nestjs/common";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { user } from "../db/schema/auth";
import { householdPerson } from "../db/schema/household-person";

export const MAX_PERSON_NAME = 50;
const UNNAMED_OWNER = "Me";

/** The household's people, the Owner first, then in the order they were added. */
export async function listPeople(db: PostgresJsDatabase, ownerId: string) {
	const rows = await selectPeople(db, ownerId);
	if (rows.some((row) => row.loginUserId === ownerId)) return rows;
	await addOwnPerson(db, ownerId);
	return selectPeople(db, ownerId);
}

/** Holding the Owner's row makes changes to the household wait for each other. */
export async function lockedPeople(tx: PostgresJsDatabase, ownerId: string) {
	await lockUsers(tx, [ownerId]);
	return listPeople(tx, ownerId);
}

/** Locks in id order, so two requests over the same Users cannot block each other for good. */
export async function lockUsers(tx: PostgresJsDatabase, userIds: string[]) {
	await tx
		.select({ id: user.id })
		.from(user)
		.where(inArray(user.id, userIds))
		.orderBy(asc(user.id))
		.for("update");
}

export function findPerson<T extends { id: string }>(people: T[], id: string) {
	const person = people.find((row) => row.id === id);
	if (!person) throw new NotFoundException("Person not found");
	return person;
}

export function ownedPerson(ownerId: string, id: string) {
	return and(eq(householdPerson.userId, ownerId), eq(householdPerson.id, id));
}

async function selectPeople(db: PostgresJsDatabase, ownerId: string) {
	const rows = await db
		.select({
			id: householdPerson.id,
			userId: householdPerson.userId,
			name: householdPerson.name,
			loginUserId: householdPerson.loginUserId,
			email: user.email,
		})
		.from(householdPerson)
		.leftJoin(user, eq(user.id, householdPerson.loginUserId))
		.where(eq(householdPerson.userId, ownerId))
		.orderBy(asc(householdPerson.createdAt), asc(householdPerson.id));
	return [
		...rows.filter((row) => row.loginUserId === ownerId),
		...rows.filter((row) => row.loginUserId !== ownerId),
	];
}

export type PersonRow = Awaited<ReturnType<typeof selectPeople>>[number];

/** Users from before households have no person yet, so it is made on first read. */
async function addOwnPerson(db: PostgresJsDatabase, ownerId: string) {
	const [owner] = await db
		.select({ name: user.name })
		.from(user)
		.where(eq(user.id, ownerId))
		.limit(1);
	const name = owner?.name.trim().slice(0, MAX_PERSON_NAME).trim() || UNNAMED_OWNER;
	await db
		.insert(householdPerson)
		.values({ userId: ownerId, loginUserId: ownerId, name })
		.onConflictDoNothing();
}
