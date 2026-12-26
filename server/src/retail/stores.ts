export const RETAIL_STORES = ["amazon", "walmart", "sams_club", "home_depot", "lowes"] as const;
export type RetailStore = (typeof RETAIL_STORES)[number];

/** How a bank names each store, as Postgres patterns. Sam's Club is tried before Walmart. */
export const STORE_PATTERNS: [RetailStore, string][] = [
	["sams_club", "sam'?s ?club"],
	["walmart", "wal-?mart|wm supercenter"],
	["amazon", "amazon|amzn"],
	["home_depot", "home ?depot"],
	["lowes", "\\mlowe'?s\\M"],
];
