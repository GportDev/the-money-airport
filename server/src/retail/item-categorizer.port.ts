export const ITEM_CATEGORIZER = "ITEM_CATEGORIZER";

/** All a provider may see. No prices, dates, order numbers, or anything about the User. */
export type CategorizerItem = { title: string; department: string | null };

export type ItemCategorizer = {
	readonly isConfigured: boolean;
	/** One Category name per item, in order. Null means unsure. Throws when it cannot answer. */
	categorize(items: CategorizerItem[], categoryNames: string[]): Promise<(string | null)[]>;
};
