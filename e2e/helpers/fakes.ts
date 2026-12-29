import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/** The folder the server's fake providers read; `playwright.config.ts` passes it as FAKE_DATA_DIR. */
export const FAKE_DATA_DIR = path.resolve("e2e/.fakes");

export function fakePath(...parts: string[]) {
	return path.join(FAKE_DATA_DIR, ...parts);
}

export function writeFake(file: string, data: unknown) {
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(file, JSON.stringify(data));
}
