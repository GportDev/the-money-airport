import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	GoneException,
	Inject,
	Injectable,
} from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { householdInvite } from "../db/schema/household-invite";
import { householdPerson } from "../db/schema/household-person";
import type { InvitePreviewDto, NewInviteDto } from "./household.types";
import {
	findPerson,
	listPeople,
	lockedPeople,
	lockUsers,
	ownedPerson,
	type PersonRow,
} from "./household-people";
import { booksOwnerId, hasMembers } from "./membership";
import {
	hashInviteToken,
	isOpenInvite,
	isUsableInvite,
	newInviteToken,
	normalizeEmail,
} from "./open-invites";

const INVITE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const INVITE_GONE = "This invite no longer works. Ask for a new one.";

type Login = { id: string; email: string };

@Injectable()
export class HouseholdInvitesService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	/** Replaces the person's open invite, so an older link stops working. */
	async create(ownerId: string, personId: string, rawEmail: string): Promise<NewInviteDto> {
		const email = normalizeEmail(rawEmail);
		const token = newInviteToken();
		const expiresAt = new Date(Date.now() + INVITE_DAYS * DAY_MS);
		await this.db.transaction(async (tx) => {
			assertCanInvite(await lockedPeople(tx, ownerId), ownerId, personId, email);
			await cancelOpenInvites(tx, ownerId, personId);
			await tx
				.insert(householdInvite)
				.values({ userId: ownerId, personId, email, tokenHash: hashInviteToken(token), expiresAt });
		});
		return { token, email, expiresAt: expiresAt.toISOString() };
	}

	async cancel(ownerId: string, personId: string) {
		await this.db.transaction(async (tx) => {
			findPerson(await lockedPeople(tx, ownerId), personId);
			await cancelOpenInvites(tx, ownerId, personId);
		});
		return { success: true };
	}

	async preview(token: string): Promise<InvitePreviewDto> {
		const invite = await usableInvite(this.db, token);
		const people = await listPeople(this.db, invite.userId);
		return {
			ownerName: ownerName(people, invite.userId),
			personName: findPerson(people, invite.personId).name,
			email: invite.email,
		};
	}

	async accept(login: Login, token: string) {
		return this.db.transaction(async (tx) => {
			const ownerId = (await usableInvite(tx, token)).userId;
			await lockUsers(tx, [ownerId, login.id]);
			// Read again: the invite could be used or cancelled while this request waited.
			const invite = await usableInvite(tx, token);
			if (invite.email !== normalizeEmail(login.email)) {
				throw new ForbiddenException(`This invite is for ${invite.email}`);
			}
			await assertCanJoin(tx, ownerId, login.id);
			await tx
				.update(householdPerson)
				.set({ loginUserId: login.id })
				.where(ownedPerson(ownerId, invite.personId));
			await tx
				.update(householdInvite)
				.set({ acceptedAt: new Date() })
				.where(eq(householdInvite.id, invite.id));
			await cancelOpenInvites(tx, login.id);
			return { ownerName: ownerName(await listPeople(tx, ownerId), ownerId) };
		});
	}
}

function assertCanInvite(people: PersonRow[], ownerId: string, personId: string, email: string) {
	const person = findPerson(people, personId);
	if (person.loginUserId) {
		throw new ConflictException(`${person.name} already has access`);
	}
	const withEmail = people.find((row) => row.email && normalizeEmail(row.email) === email);
	if (withEmail?.loginUserId === ownerId) {
		throw new BadRequestException("This is your own email");
	}
	if (withEmail) {
		throw new ConflictException(`${withEmail.name} already joined with this email`);
	}
}

async function assertCanJoin(tx: PostgresJsDatabase, ownerId: string, loginId: string) {
	if ((await booksOwnerId(tx, loginId)) !== loginId) {
		throw new ConflictException("You are already in a household. Leave it first.");
	}
	if (await hasMembers(tx, loginId)) {
		throw new ConflictException("You share your own books. Remove everyone's access first.");
	}
	// An Owner who joined another household no longer works in these books.
	if ((await booksOwnerId(tx, ownerId)) !== ownerId) {
		throw new GoneException(INVITE_GONE);
	}
}

async function usableInvite(db: PostgresJsDatabase, token: string) {
	const [invite] = await db
		.select()
		.from(householdInvite)
		.where(and(eq(householdInvite.tokenHash, hashInviteToken(token)), isUsableInvite()))
		.limit(1);
	if (!invite) throw new GoneException(INVITE_GONE);
	return invite;
}

async function cancelOpenInvites(tx: PostgresJsDatabase, ownerId: string, personId?: string) {
	await tx
		.update(householdInvite)
		.set({ cancelledAt: new Date() })
		.where(
			and(
				eq(householdInvite.userId, ownerId),
				personId ? eq(householdInvite.personId, personId) : undefined,
				isOpenInvite(),
			),
		);
}

function ownerName(people: PersonRow[], ownerId: string) {
	return people.find((row) => row.loginUserId === ownerId)?.name ?? "";
}
