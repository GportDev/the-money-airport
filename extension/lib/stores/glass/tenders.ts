const STORE_CREDIT = /gift ?card|walmart cash|sam.s cash|rewards|store credit|ebt|snap/i;

/** Money that never reaches a card Statement. */
export function isStoreCredit(text: string) {
	return STORE_CREDIT.test(text);
}
