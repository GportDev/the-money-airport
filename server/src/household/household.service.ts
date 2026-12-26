import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { user } from "../db/schema/auth";
import { householdPerson } from "../db/schema/household-person";
import type { HouseholdDto, HouseholdPersonDto } from "./household.types";
import { listPeople } from "./household-people";
import { transactionCounts } from "./person-marks";

const MAX_PEOPLE = 10;

type PersonRow = typeof householdPerson.$inferSelect;

@Injectable()
export class HouseholdService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	async get(ownerId: string, loginId: string): Promise<HouseholdDto> {
		const people = await listPeople(this.db, ownerId);
		const counts = await transactionCounts(this.db, ownerId);
		return { people: people.map((row) => toDto(row, loginId, counts.get(row.id) ?? 0)) };
	}

	async addPerson(ownerId: string, loginId: string, name: string) {
		const id = await this.db.transaction(async (tx) => {
			const people = await lockedPeople(tx, ownerId);
			if (people.length >= MAX_PEOPLE) {
				throw new BadRequestException(`A household has at most ${MAX_PEOPLE} people`);
			}
			assertNameIsFree(people, name);
			const [row] = await tx.insert(householdPerson).values({ userId: ownerId, name }).returning();
			if (!row) throw new Error("Could not add the person");
			return row.id;
		});
		return this.person(ownerId, loginId, id);
	}

	async renamePerson(ownerId: string, loginId: string, id: string, name: string) {
		await this.db.transaction(async (tx) => {
			const people = await lockedPeople(tx, ownerId);
			findPerson(people, id);
			assertNameIsFree(
				people.filter((row) => row.id !== id),
				name,
			);
			await tx.update(householdPerson).set({ name }).where(ownedPerson(ownerId, id));
		});
		return this.person(ownerId, loginId, id);
	}

	async removePerson(ownerId: string, id: string) {
		await this.db.transaction(async (tx) => {
			const person = findPerson(await lockedPeople(tx, ownerId), id);
			if (person.loginUserId === ownerId) {
				throw new BadRequestException("Your own person cannot be deleted");
			}
			await tx.delete(householdPerson).where(ownedPerson(ownerId, id));
		});
		return { success: true };
	}

	private async person(ownerId: string, loginId: string, id: string) {
		return findPerson((await this.get(ownerId, loginId)).people, id);
	}
}

function ownedPerson(ownerId: string, id: string) {
	return and(eq(householdPerson.userId, ownerId), eq(householdPerson.id, id));
}

/** Holding the Owner's row makes changes to the household wait for each other. */
async function lockedPeople(tx: PostgresJsDatabase, ownerId: string) {
	await tx.select({ id: user.id }).from(user).where(eq(user.id, ownerId)).for("update");
	return listPeople(tx, ownerId);
}

function findPerson<T extends { id: string }>(people: T[], id: string) {
	const person = people.find((row) => row.id === id);
	if (!person) throw new NotFoundException("Person not found");
	return person;
}

function assertNameIsFree(others: PersonRow[], name: string) {
	if (others.some((row) => row.name.toLowerCase() === name.toLowerCase())) {
		throw new BadRequestException(`${name} is already in the household`);
	}
}

function toDto(row: PersonRow, loginId: string, transactionCount: number): HouseholdPersonDto {
	return {
		id: row.id,
		name: row.name,
		isYou: row.loginUserId === loginId,
		isOwner: row.loginUserId === row.userId,
		hasLogin: row.loginUserId !== null,
		transactionCount,
	};
}
