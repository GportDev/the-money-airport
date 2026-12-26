import type { CategorizerItem, ItemCategorizer } from "./item-categorizer.port";

const KEYWORDS: { title: RegExp; category: string }[] = [
	{ title: /\b(milk|bread|eggs|coffee|banana)/i, category: "Groceries" },
	{ title: /\b(vitamin|bandage)/i, category: "Healthcare" },
	{ title: /\b(headphones|backpack|lamp)/i, category: "Shopping" },
	{ title: /\bnot your category\b/i, category: "Made Up" },
];

/** Offline provider for tests. "AI down" in a title makes it fail, as an outage would. */
export class FakeItemCategorizer implements ItemCategorizer {
	readonly isConfigured = true;

	async categorize(items: CategorizerItem[]) {
		if (items.some((item) => /\bAI down\b/i.test(item.title))) {
			throw new Error("Fake AI outage");
		}
		return items.map(
			(item) => KEYWORDS.find((entry) => entry.title.test(item.title))?.category ?? null,
		);
	}
}
