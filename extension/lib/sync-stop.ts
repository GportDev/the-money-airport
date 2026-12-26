import type { SyncProblem } from "./types";

/** Ends a sync for a reason the User is told about. */
export class SyncStop extends Error {
	constructor(
		readonly problem: SyncProblem,
		message: string,
	) {
		super(message);
	}
}
