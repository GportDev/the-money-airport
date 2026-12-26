import { asc, eq } from "drizzle-orm";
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

async function selectPeople(db: PostgresJsDatabase, ownerId: string) {
	const rows = await db
		.select()
		.from(householdPerson)
		.where(eq(householdPerson.userId, ownerId))
		.orderBy(asc(householdPerson.createdAt), asc(householdPerson.id));
	return [
		...rows.filter((row) => row.loginUserId === ownerId),
		...rows.filter((row) => row.loginUserId !== ownerId),
	];
}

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
