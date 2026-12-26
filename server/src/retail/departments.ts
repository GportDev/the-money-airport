import type { CategoryDto } from "../categories/categories.service";

/**
 * Store departments that hold one kind of thing, and the Category names Users give it. The first
 * name the User has wins. Mixed departments, such as Seasonal, are left out so AI reads the title.
 */
const DEPARTMENT_CATEGORIES: { department: RegExp; names: string[] }[] = [
	{
		department: /^(food|grocery|groceries|produce|dairy|frozen|bakery|meat)\b/i,
		names: ["Groceries", "Food"],
	},
	{
		department: /^(household essentials|cleaning supplies|paper goods)\b/i,
		names: ["Household", "Household Supplies", "Home Supplies"],
	},
	{ department: /^pets?\b/i, names: ["Pets", "Pet", "Pet Care"] },
	{ department: /^(clothing|apparel|shoes)\b/i, names: ["Clothing", "Clothes", "Apparel"] },
	{ department: /^baby\b/i, names: ["Baby", "Kids", "Children"] },
	{
		department: /^(health|pharmacy|medicine)\b/i,
		names: ["Healthcare", "Health", "Medical", "Pharmacy"],
	},
	{ department: /^(personal care|beauty)\b/i, names: ["Personal Care", "Beauty"] },
	{ department: /^electronics\b/i, names: ["Electronics", "Tech"] },
	{ department: /^toys\b/i, names: ["Toys", "Kids", "Children"] },
	{ department: /^books\b/i, names: ["Books"] },
	{ department: /^(patio and garden|garden)\b/i, names: ["Garden"] },
	{ department: /^home improvement\b/i, names: ["Home Improvement"] },
	{ department: /^(auto|automotive)\b/i, names: ["Auto", "Car", "Car Maintenance"] },
];

export function categoryForDepartment(department: string | null, categories: CategoryDto[]) {
	const mapping = department
		? DEPARTMENT_CATEGORIES.find((entry) => entry.department.test(department.trim()))
		: undefined;
	const byName = new Map(categories.map((row) => [row.name.toLowerCase(), row]));
	const name = mapping?.names.find((candidate) => byName.has(candidate.toLowerCase()));
	return name ? (byName.get(name.toLowerCase()) ?? null) : null;
}
