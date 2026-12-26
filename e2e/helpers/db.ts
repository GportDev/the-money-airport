import { execFileSync } from "node:child_process";

/** The database Playwright's server uses, so direct seeds land in the same one. */
export function databaseName() {
	const url = process.env.DATABASE_URL ?? "postgresql://money:money@localhost:5433/money_airport";
	return new URL(url).pathname.slice(1);
}

/** For states the API never makes, like an invite that expired. */
export function runSql(statement: string) {
	const psql = ["exec", "money-airport-postgres", "psql", "-U", "money", "-d", databaseName()];
	execFileSync("docker", [...psql, "-v", "ON_ERROR_STOP=1", "-c", statement]);
}
