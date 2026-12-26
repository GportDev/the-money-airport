import { BadRequestException } from "@nestjs/common";

/** Marks a place in a list sorted by date, then id. */
export function encodeCursor(date: string, id: string) {
	return Buffer.from(JSON.stringify([date, id])).toString("base64url");
}

export function decodeCursor(cursor: string) {
	try {
		const [date, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown[];
		if (
			typeof date === "string" &&
			/^\d{4}-\d{2}-\d{2}$/.test(date) &&
			typeof id === "string" &&
			/^[0-9a-f-]{36}$/i.test(id)
		) {
			return { date, id };
		}
	} catch {
		// Fall through to the error below.
	}
	throw new BadRequestException("Invalid cursor");
}
