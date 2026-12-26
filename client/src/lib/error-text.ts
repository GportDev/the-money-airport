import { ApiError } from "@/api/client";

/** The server's own message, or the fallback when it sent none. */
export function errorText(error: unknown, fallback: string) {
	return (error instanceof ApiError && error.apiMessage) || fallback;
}
