import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { PluggyError, UNREACHABLE } from "./pluggy-error";
import type { PluggyTransport } from "./pluggy-transport.port";

type Raw = Record<string, unknown>;

type FakeItem = { item: Raw; accounts: Raw[] };

type FakeClient = {
	clientSecret: string;
	/** Pluggy's code for a refused sign-in. */
	signInError?: string;
	isDown?: boolean;
	/** Paths that start with `path` answer this code. */
	failures?: { path: string; code: string }[];
	items: Record<string, FakeItem>;
};

const KEY_PREFIX = "fake:";

/**
 * Offline Pluggy for tests: `pluggy/{clientId}.json` holds one application's secret and raw
 * answers, and `.log` every request it got.
 */
export class FakePluggy implements PluggyTransport {
	constructor(private readonly dataDir: string) {}

	async signIn(clientId: string, clientSecret: string) {
		const client = await this.client(clientId);
		if (!client) throw new PluggyError("CLIENT_KEYS_UNAUTHORIZED");
		await this.log(clientId, "/auth");
		if (client.isDown) throw new PluggyError(UNREACHABLE);
		if (client.signInError) throw new PluggyError(client.signInError);
		if (client.clientSecret !== clientSecret) throw new PluggyError("CLIENT_KEYS_UNAUTHORIZED");
		return { apiKey: `${KEY_PREFIX}${clientId}` };
	}

	async get(apiKey: string, pathWithQuery: string) {
		const clientId = apiKey.slice(KEY_PREFIX.length);
		const client = await this.client(clientId);
		if (!client) throw new PluggyError("CLIENT_KEYS_UNAUTHORIZED");
		await this.log(clientId, pathWithQuery);
		const failure = client.failures?.find((entry) => pathWithQuery.startsWith(entry.path));
		if (failure) throw new PluggyError(failure.code);
		return answer(client, new URL(pathWithQuery, "https://fake.invalid"));
	}

	/** Names of files come from the client, so anything but a plain id is an unknown one. */
	private async client(clientId: string): Promise<FakeClient | null> {
		if (!/^[\w-]+$/.test(clientId)) return null;
		try {
			return JSON.parse(await readFile(this.file(clientId, "json"), "utf8")) as FakeClient;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw error;
		}
	}

	private log(clientId: string, request: string) {
		return appendFile(this.file(clientId, "log"), `${request}\n`);
	}

	private file(clientId: string, extension: "json" | "log") {
		return path.join(this.dataDir, "pluggy", `${clientId}.${extension}`);
	}
}

function answer(client: FakeClient, url: URL): unknown {
	const [, resource, id] = url.pathname.split("/");
	if (resource === "items") {
		const found = client.items[id ?? ""];
		if (!found) throw new PluggyError("ITEM_NOT_FOUND");
		return found.item;
	}
	if (resource === "accounts") {
		return { results: client.items[url.searchParams.get("itemId") ?? ""]?.accounts ?? [] };
	}
	throw new PluggyError("HTTP_404");
}
