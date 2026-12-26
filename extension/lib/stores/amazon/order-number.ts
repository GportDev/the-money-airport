const ORDER_NUMBER = /\b(?:\d{3}|D\d{2})-\d{7}-\d{7}\b/;

export function orderNumberIn(text: string | null | undefined) {
	return text?.match(ORDER_NUMBER)?.[0] ?? null;
}
