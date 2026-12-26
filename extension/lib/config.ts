import { STORES, storeHosts } from "./stores/hosts";
import type { StoreId } from "./types";

const STORE_PAGE_DELAY_MS = 1500;

export const APP_ORIGIN: string = import.meta.env.WXT_APP_ORIGIN;
export const API_URL: string = import.meta.env.WXT_API_URL;

const FIXTURE_PORT: string | undefined = import.meta.env.WXT_STORE_FIXTURE_PORT;

export const IS_FIXTURE_BUILD = Boolean(FIXTURE_PORT);

/** Stores are read slowly on purpose. Only the test build, which reads saved pages, goes faster. */
export const PAGE_DELAY_MS = IS_FIXTURE_BUILD
	? Number(import.meta.env.WXT_PAGE_DELAY_MS)
	: STORE_PAGE_DELAY_MS;

/** How long a page may take to draw itself before it counts as an unknown shape. */
export const DRAW_TIMEOUT_MS = IS_FIXTURE_BUILD ? 2_000 : 20_000;

/** Where a store's pages are. The test build gives each store its own port on localhost. */
export function storeOrigin(store: StoreId) {
	const index = STORES.findIndex((item) => item.id === store);
	return IS_FIXTURE_BUILD
		? `http://localhost:${Number(FIXTURE_PORT) + index}`
		: storeHosts(store).origin;
}
