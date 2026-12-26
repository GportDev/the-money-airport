export type ShareItem = { id: string; price: number; tax: number | null };

/**
 * Each item's share of a charge, in cents. Shares follow price, plus tax when the store gives it
 * for every item, so shipping, tips, and coupons spread in proportion. They always add up.
 */
export function sharesOf(items: ShareItem[], amount: number): Map<string, number> {
	const weights = weightsOf(items);
	const totalWeight = sum(weights);
	const exact = weights.map((weight) => (amount * weight) / totalWeight);
	const shares = exact.map(Math.floor);
	const byRemainder = exact
		.map((value, index) => ({ index, remainder: value - Math.floor(value) }))
		.sort((a, b) => b.remainder - a.remainder || a.index - b.index);
	const leftover = amount - sum(shares);
	for (const { index } of byRemainder.slice(0, leftover)) {
		shares[index] = (shares[index] ?? 0) + 1;
	}
	return new Map(items.map((item, index) => [item.id, shares[index] ?? 0]));
}

function weightsOf(items: ShareItem[]) {
	const hasItemTax = items.every((item) => item.tax !== null);
	const weights = items.map((item) => item.price + (hasItemTax ? (item.tax ?? 0) : 0));
	// Shipping charged for free items has no price to follow.
	return sum(weights) > 0 ? weights : items.map(() => 1);
}

function sum(values: number[]) {
	return values.reduce((total, value) => total + value, 0);
}

/** One part per Category, biggest first. Free items add nothing, so they make no part. */
export function partsOf(items: { categoryId: string; amount: number }[]) {
	const totals = new Map<string, number>();
	for (const item of items) {
		totals.set(item.categoryId, (totals.get(item.categoryId) ?? 0) + item.amount);
	}
	return [...totals]
		.map(([categoryId, amount]) => ({ categoryId, amount }))
		.filter((part) => part.amount > 0)
		.sort((a, b) => b.amount - a.amount);
}
