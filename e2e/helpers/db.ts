import { execFileSync } from "node:child_process";

/** The database Playwright's server uses, so direct seeds land in the same one. */
export function databaseName() {
	const url = process.env.DATABASE_URL ?? "postgresql://money:money@localhost:5433/money_airport";
	return new URL(url).pathname.slice(1);
}

/** Runs SQL in the local test database. Callers check what they interpolate. */
export function runSql(sql: string) {
	return execFileSync(
		"docker",
		[
			"exec",
			"money-airport-postgres",
			"psql",
			"-U",
			"money",
			"-d",
			databaseName(),
			"-qAt",
			"-c",
			sql,
		],
		{ encoding: "utf8" },
	).trim();
}
