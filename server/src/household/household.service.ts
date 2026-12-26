import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { householdInvite } from "../db/schema/household-invite";
import { householdPerson } from "../db/schema/household-person";
import type { HouseholdDto, HouseholdPersonDto, PersonInviteDto } from "./household.types";
import {
	findPerson,
	listPeople,
	lockedPeople,
	ownedPerson,
	type PersonRow,
} from "./household-people";
import { isOpenInvite } from "./open-invites";
import { transactionCounts } from "./person-marks";

const MAX_PEOPLE = 10;

@Injectable()
export class HouseholdService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	async get(ownerId: string, loginId: string): Promise<HouseholdDto> {
		const isOwner = ownerId === loginId;
		const people = await listPeople(this.db, ownerId);
		const [counts, invites] = await Promise.all([
			transactionCounts(this.db, ownerId),
			isOwner ? this.openInvites(ownerId) : new Map<string, PersonInviteDto>(),
		]);
		return {
			role: isOwner ? "owner" : "member",
			ownerName: people.find((row) => row.loginUserId === ownerId)?.name ?? "",
			people: people.map((row) =>
				toDto(row, loginId, counts.get(row.id) ?? 0, invites.get(row.id) ?? null),
			),
		};
	}

	async addPerson(ownerId: string, name: string) {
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
		return this.person(ownerId, id);
	}

	async renamePerson(ownerId: string, id: string, name: string) {
		await this.db.transaction(async (tx) => {
			const people = await lockedPeople(tx, ownerId);
			findPerson(people, id);
			assertNameIsFree(
				people.filter((row) => row.id !== id),
				name,
			);
			await tx.update(householdPerson).set({ name }).where(ownedPerson(ownerId, id));
		});
		return this.person(ownerId, id);
	}

	async removePerson(ownerId: string, id: string) {
		await this.db.transaction(async (tx) => {
			const person = findPerson(await lockedPeople(tx, ownerId), id);
			if (person.loginUserId === ownerId) {
				throw new BadRequestException("Your own person cannot be deleted");
			}
			if (person.loginUserId) {
				throw new ConflictException(`Remove ${person.name}'s access first`);
			}
			await tx.delete(householdPerson).where(ownedPerson(ownerId, id));
		});
		return { success: true };
	}

	/** The person stays in the household without a login, and keeps their marked Transactions. */
	async removeAccess(ownerId: string, id: string) {
		await this.db.transaction(async (tx) => {
			const person = findPerson(await lockedPeople(tx, ownerId), id);
			if (person.loginUserId === ownerId) {
				throw new BadRequestException("Your own access cannot be removed");
			}
			await tx.update(householdPerson).set({ loginUserId: null }).where(ownedPerson(ownerId, id));
		});
		return this.person(ownerId, id);
	}

	async leave(ownerId: string, loginId: string) {
		if (ownerId === loginId) {
			throw new ConflictException("You own this household, so you cannot leave it");
		}
		await this.db
			.update(householdPerson)
			.set({ loginUserId: null })
			.where(and(eq(householdPerson.userId, ownerId), eq(householdPerson.loginUserId, loginId)));
		return { success: true };
	}

	/** People are only changed by the Owner, so the Owner is the login here. */
	private async person(ownerId: string, id: string) {
		return findPerson((await this.get(ownerId, ownerId)).people, id);
	}

	private async openInvites(ownerId: string) {
		const rows = await this.db
			.select({
				personId: householdInvite.personId,
				email: householdInvite.email,
				expiresAt: householdInvite.expiresAt,
			})
			.from(householdInvite)
			.where(and(eq(householdInvite.userId, ownerId), isOpenInvite()));
		const now = new Date();
		return new Map(
			rows.map(({ personId, email, expiresAt }) => [
				personId,
				{ email, expiresAt: expiresAt.toISOString(), isExpired: expiresAt <= now },
			]),
		);
	}
}

function assertNameIsFree(others: PersonRow[], name: string) {
	if (others.some((row) => row.name.toLowerCase() === name.toLowerCase())) {
		throw new BadRequestException(`${name} is already in the household`);
	}
}

function toDto(
	row: PersonRow,
	loginId: string,
	transactionCount: number,
	invite: PersonInviteDto | null,
): HouseholdPersonDto {
	return {
		id: row.id,
		name: row.name,
		isYou: row.loginUserId === loginId,
		isOwner: row.loginUserId === row.userId,
		hasLogin: row.loginUserId !== null,
		email: row.email,
		transactionCount,
		invite,
	};
}
