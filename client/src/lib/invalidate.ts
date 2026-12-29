import type { QueryClient } from "@tanstack/react-query";

/** A sync, connect, or BankAccount edit can change balances, Transactions, and every rollup. */
export function invalidateLedger(client: QueryClient) {
	return Promise.all([
		client.invalidateQueries({ queryKey: ["accounts"] }),
		client.invalidateQueries({ queryKey: ["credit-cards"] }),
		client.invalidateQueries({ queryKey: ["installments"] }),
		client.invalidateQueries({ queryKey: ["transactions"] }),
		client.invalidateQueries({ queryKey: ["dashboard"] }),
		client.invalidateQueries({ queryKey: ["budgets"] }),
		client.invalidateQueries({ queryKey: ["reports"] }),
		client.invalidateQueries({ queryKey: ["investments"] }),
		client.invalidateQueries({ queryKey: ["goals"] }),
		client.invalidateQueries({ queryKey: ["forecast"] }),
		client.invalidateQueries({ queryKey: ["retail"] }),
	]);
}

/** Budget, Forecasting, and Recurring all read the same plan lines (CAP-57). */
export function invalidatePlan(client: QueryClient) {
	return Promise.all([
		client.invalidateQueries({ queryKey: ["budgets"] }),
		client.invalidateQueries({ queryKey: ["forecast"] }),
		client.invalidateQueries({ queryKey: ["recurring"] }),
		client.invalidateQueries({ queryKey: ["dashboard"] }),
	]);
}
