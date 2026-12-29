import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { decryptToken, encryptToken } from "../crypto/token-crypto";
import { DATABASE } from "../db/db.module";
import { pluggyCredential } from "../db/schema/pluggy-credential";
import type { PluggyCredentials } from "./pluggy.types";
import { PluggyClient } from "./pluggy-client";

type Database = PostgresJsDatabase;
type Executor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

/** The User's own Pluggy application: one Client ID and Client Secret for all their banks. */
@Injectable()
export class PluggyCredentialsService {
	constructor(
		@Inject(DATABASE) private readonly db: Database,
		private readonly config: ConfigService,
		private readonly client: PluggyClient,
	) {}

	async isSaved(userId: string) {
		return (await this.find(userId)) !== null;
	}

	/** Signs in with what the User just typed, or with what is saved. */
	async signIn(userId: string, typed?: PluggyCredentials) {
		return this.client.signIn(typed ?? (await this.saved(userId)));
	}

	/** Saves new credentials once Pluggy accepts them. */
	async replace(userId: string, credentials: PluggyCredentials) {
		await this.client.signIn(credentials);
		await this.save(this.db, userId, credentials);
	}

	/** Callers check with Pluggy first; nothing it refuses is stored. */
	async save(db: Executor, userId: string, { clientId, clientSecret }: PluggyCredentials) {
		const values = {
			clientId,
			clientSecret: encryptToken(clientSecret, this.encryptionKey()),
			updatedAt: new Date(),
		};
		await db
			.insert(pluggyCredential)
			.values({ ...values, userId })
			.onConflictDoUpdate({ target: pluggyCredential.userId, set: values });
	}

	private async saved(userId: string): Promise<PluggyCredentials> {
		const row = await this.find(userId);
		if (!row) throw new BadRequestException("Enter your Pluggy Client ID and Client Secret.");
		return {
			clientId: row.clientId,
			clientSecret: decryptToken(row.clientSecret, this.encryptionKey()),
		};
	}

	private async find(userId: string) {
		const [row] = await this.db
			.select()
			.from(pluggyCredential)
			.where(eq(pluggyCredential.userId, userId))
			.limit(1);
		return row ?? null;
	}

	private encryptionKey() {
		const key = this.config.get<string>("ENCRYPTION_KEY");
		if (!key) throw new BadRequestException("ENCRYPTION_KEY is required");
		return key;
	}
}
