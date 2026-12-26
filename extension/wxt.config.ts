import { defineConfig } from "wxt";
import { STORES } from "./lib/stores/hosts";

/** The Playwright build reads saved store pages from localhost instead of the stores. */
const E2E_MODE = "e2e";

export default defineConfig({
	imports: false,
	manifest: ({ mode }) => {
		const apiOrigin = new URL(import.meta.env.WXT_API_URL).origin;
		const appHosts = [...new Set([`${import.meta.env.WXT_APP_ORIGIN}/*`, `${apiOrigin}/*`])];
		const storeHosts = STORES.flatMap((store) => store.hosts);
		return {
			name: "Money Airport Retail Sync",
			description: "Reads your own store orders and sends them to Money Airport.",
			permissions: ["alarms", "scripting", "storage"],
			host_permissions: mode === E2E_MODE ? [...appHosts, "http://localhost/*"] : appHosts,
			optional_host_permissions: storeHosts,
		};
	},
	webExt: { disabled: true },
});
