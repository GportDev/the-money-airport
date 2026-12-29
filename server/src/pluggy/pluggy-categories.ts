/** Pluggy category ids to seeded Categories; the longest prefix wins and null stays Uncategorized. */
const BY_PREFIX: Record<string, string | null> = {
	"01": "Salary",
	"02": "Debt Payment",
	"04": "Transfer",
	// A Pix to someone else is spending the User has to name.
	"05": null,
	"0510": "Debt Payment",
	"0701": "Utilities",
	"0702": "Education",
	"0703": "Healthcare",
	"0704": "Entertainment",
	"08": "Shopping",
	"09": "Subscriptions",
	"10": "Groceries",
	"11": "Dining",
	"12": "Transport",
	"13": "Giving",
	"14": "Entertainment",
	"17": "Housing",
	"1702": "Utilities",
	"18": "Healthcare",
	"19": "Transport",
	"20": "Insurance",
	"21": "Entertainment",
};
const PREFIXES = Object.keys(BY_PREFIX).sort((a, b) => b.length - a.length);

export function categoryNameForPluggy(categoryId: string | null | undefined) {
	const prefix = PREFIXES.find((entry) => categoryId?.startsWith(entry));
	return prefix ? (BY_PREFIX[prefix] ?? null) : null;
}
