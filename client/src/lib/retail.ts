import type { ChargeReason, ChargeStatus, RetailStore } from "@/types";

export const STORES: Record<RetailStore, { name: string; ordersUrl: string }> = {
	amazon: { name: "Amazon", ordersUrl: "https://www.amazon.com/your-orders/orders" },
	walmart: { name: "Walmart", ordersUrl: "https://www.walmart.com/orders" },
	sams_club: { name: "Sam's Club", ordersUrl: "https://www.samsclub.com/orders" },
	home_depot: { name: "Home Depot", ordersUrl: "https://www.homedepot.com/order/view/summary" },
	lowes: { name: "Lowe's", ordersUrl: "https://www.lowes.com/mylowes/orders" },
};

export const CHARGE_STATUSES: Record<
	ChargeStatus,
	{ label: string; tone: "neutral" | "positive" | "warning" }
> = {
	applied: { label: "Applied", tone: "positive" },
	review: { label: "Needs review", tone: "warning" },
	waiting: { label: "Waiting for the bank charge", tone: "neutral" },
	by_you: { label: "Already categorized by you", tone: "neutral" },
	no_match: { label: "No match", tone: "neutral" },
	nothing: { label: "Nothing to match", tone: "neutral" },
};

/** What the User has to do next, in the row and in the drawer. */
export const REASON_TEXT: Record<ChargeReason, string> = {
	pick_transaction: "Pick the Transaction.",
	pick_items: "Pick the items this charge paid for.",
	pick_category: "Pick a Category for every item.",
	pick_part: "Pick the part this refund pays back.",
	ready: "Ready to apply.",
	purchase: "Waits until the purchase is applied.",
};

/** "12 orders", "1 order". */
export function countOf(count: number, noun: string) {
	return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
