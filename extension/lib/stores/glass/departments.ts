/** The first number of Walmart's category path names the department on walmart.com. */
const DEPARTMENTS: Record<string, string> = {
	"976759": "Food",
	"976760": "Health and Medicine",
	"1005862": "Personal Care",
	"1085666": "Beauty",
	"1115193": "Household Essentials",
	"1229749": "Office Supplies",
	"1334134": "Arts, Crafts and Sewing",
	"1072864": "Home Improvement",
	"2636": "Video Games",
	"3920": "Books",
	"3944": "Electronics",
	"4044": "Home",
	"4125": "Sports and Outdoors",
	"4171": "Toys",
	"5427": "Baby",
	"5428": "Patio and Garden",
	"5438": "Clothing",
	"5440": "Pets",
	"91083": "Auto and Tires",
};

export function departmentOf(categoryPath: string | undefined) {
	return DEPARTMENTS[categoryPath?.split(":")[0] ?? ""] ?? null;
}
