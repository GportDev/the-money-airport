import { execFileSync } from "node:child_process";

/** The extension specs load this build, which reads store pages from localhost. */
export default function buildExtension() {
	execFileSync("pnpm", ["--filter", "extension", "build:e2e"], { stdio: "pipe" });
}
