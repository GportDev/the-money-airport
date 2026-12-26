import { createServer, type Server } from "node:http";

export type StorePage = { html: string } | { redirect: string };
export type StorePages = (path: string, query: URLSearchParams) => StorePage | null;

/** Serves made-up store pages where the test build of the extension looks for a store. */
export class StoreServer {
	readonly visited: string[] = [];
	private server: Server | null = null;

	constructor(
		private readonly port: number,
		public pages: StorePages,
	) {}

	async start() {
		const server = createServer((request, response) => {
			const url = new URL(request.url ?? "/", `http://localhost:${this.port}`);
			this.visited.push(url.pathname);
			const page = this.pages(url.pathname, url.searchParams);
			if (page && "redirect" in page) {
				response.writeHead(302, { Location: page.redirect }).end();
				return;
			}
			response.writeHead(page ? 200 : 404, { "Content-Type": "text/html; charset=utf-8" });
			response.end(page?.html ?? "<title>Not found</title>");
		});
		this.server = server;
		await new Promise<void>((resolve) => server.listen(this.port, resolve));
	}

	async stop() {
		this.server?.closeAllConnections();
		await new Promise((resolve) => this.server?.close(resolve));
	}
}

/** "December 20, 2026", the way stores write dates. */
export function storeDate(isoDate: string) {
	return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(
		new Date(`${isoDate}T00:00:00Z`),
	);
}

export function dollars(cents: number) {
	return `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;
}
