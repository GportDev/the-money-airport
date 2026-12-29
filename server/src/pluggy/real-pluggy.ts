import { PluggyError, UNREACHABLE } from "./pluggy-error";
import type { PluggyTransport } from "./pluggy-transport.port";

const API = "https://api.pluggy.ai";
const TIMEOUT_MS = 20_000;

export class RealPluggy implements PluggyTransport {
	signIn(clientId: string, clientSecret: string) {
		return answer(`${API}/auth`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ clientId, clientSecret }),
		});
	}

	get(apiKey: string, path: string) {
		return answer(`${API}${path}`, { headers: { "X-API-KEY": apiKey } });
	}
}

async function answer(url: string, init: RequestInit): Promise<unknown> {
	const response = await reach(url, init);
	const body = await jsonOf(response);
	if (!response.ok) throw new PluggyError(errorCode(body) ?? `HTTP_${response.status}`);
	return body;
}

async function reach(url: string, init: RequestInit) {
	try {
		return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
	} catch (_error) {
		throw new PluggyError(UNREACHABLE);
	}
}

async function jsonOf(response: Response): Promise<unknown> {
	try {
		return await response.json();
	} catch (_error) {
		return null;
	}
}

function errorCode(body: unknown) {
	if (typeof body !== "object" || body === null || !("codeDescription" in body)) return null;
	return typeof body.codeDescription === "string" ? body.codeDescription : null;
}
