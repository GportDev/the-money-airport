/**
 * CAP-97: moves Budget amounts and RecurringItems into plan lines. Safe to run again; rows that
 * already moved are skipped. Run it once after `pnpm db:push` on each environment.
 *
 * Usage: pnpm db:migrate-plan            (every User)
 *        pnpm db:migrate-plan you@x.com  (one User)
 */
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { user } from "../src/db/schema/auth";
import { migratePlanLines } from "../src/forecast/plan-migration";

if (!process.env.DATABASE_URL) {
	try {
		process.loadEnvFile(join(__dirname, "..", ".env"));
	} catch {
		// Fall back to the shell environment.
	}
}

async function main() {
	const url = process.env.DATABASE_URL;
	if (!url) throw new Error("DATABASE_URL is not set");
	const client = postgres(url, { max: 1 });
	const db = drizzle(client);
	try {
		const email = process.argv[2];
		const users = await db
			.select({ id: user.id })
			.from(user)
			.where(email ? eq(user.email, email) : undefined);
		let budgets = 0;
		let recurring = 0;
		for (const { id } of users) {
			const result = await migratePlanLines(db, id);
			budgets += result.budgets;
			recurring += result.recurring;
		}
		process.stdout.write(
			`Moved ${budgets} budget amounts and ${recurring} recurring bills for ${users.length} users\n`,
		);
	} finally {
		await client.end();
	}
}

main().catch((error: unknown) => {
	process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
	process.exit(1);
});
