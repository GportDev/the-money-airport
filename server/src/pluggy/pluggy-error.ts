import {
	BadGatewayException,
	BadRequestException,
	type HttpException,
	NotFoundException,
} from "@nestjs/common";

export const UNREACHABLE = "UNREACHABLE";
const REFUSED_CREDENTIALS = new Set([
	"CLIENT_KEYS_UNAUTHORIZED",
	"CLIENT_SECRET_EXPIRED",
	"CLIENT_DISABLED",
]);

/** Error codes and Item states that only the User can clear, in Pluggy Passport. */
const LOST_ACCESS = new Set([
	"LOGIN_ERROR",
	"INVALID_CREDENTIALS",
	"USER_AUTHORIZATION_EXPIRED",
	"USER_AUTHORIZATION_REVOKED",
	"USER_AUTHORIZATION_NOT_GRANTED",
	"USER_NOT_SUPPORTED",
	"WAITING_USER_INPUT",
	"WAITING_USER_ACTION",
	"ITEM_NOT_FOUND",
]);

/** Carries Pluggy's error code and nothing else, so it is safe to log. */
export class PluggyError extends Error {
	constructor(readonly code: string) {
		super(`Pluggy answered ${code}`);
	}
}

export function pluggyErrorCode(error: unknown) {
	return error instanceof PluggyError ? error.code : "PLUGGY_ERROR";
}

export function isRefusedCredentials(code: string) {
	return REFUSED_CREDENTIALS.has(code);
}

export function isAccessLost(code: string) {
	return LOST_ACCESS.has(code);
}

/** What the User reads when an action on Pluggy fails; other errors pass through. */
export function rethrowForUser(error: unknown): never {
	throw error instanceof PluggyError ? httpError(error.code) : error;
}

function httpError(code: string): HttpException {
	if (isRefusedCredentials(code)) {
		return new BadRequestException("Pluggy did not accept this Client ID and secret.");
	}
	if (code === "ITEM_NOT_FOUND") {
		return new NotFoundException(
			"Pluggy can't find this connection. Check that it is on under API access in Passport.",
		);
	}
	return new BadGatewayException("Could not reach Pluggy. Try again.");
}
