import { NotFoundException } from "@nestjs/common";
import { and, eq, isNull, type SQL } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { z } from "zod";
import { householdPerson } from "../db/schema/household-person";
import { transaction } from "../db/schema/transaction";

const SHARED = "shared";

/** A person's id, "shared" for Transactions marked to nobody, or missing for everyone. */
export type PersonFilter = string | undefined;

export const personParam = z.union([z.literal(SHARED), z.uuid()]).optional();

/** Transactions that belong in the view; undefined, which filters nothing, for everyone. */
export function markedTo(person: PersonFilter): SQL | undefined {
	if (person === undefined) return undefined;
	return person === SHARED ? isNull(transaction.personId) : eq(transaction.personId, person);
}

export async function assertPersonFilter(
	db: PostgresJsDatabase,
	userId: string,
	person: PersonFilter,
) {
	if (person === undefined || person === SHARED) return;
	const [found] = await db
		.select({ id: householdPerson.id })
		.from(householdPerson)
		.where(and(eq(householdPerson.userId, userId), eq(householdPerson.id, person)))
		.limit(1);
	if (!found) throw new NotFoundException("Person not found");
}
