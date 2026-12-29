const DOCUMENTS = [
	/[\d•*]{3}\.[\d•*]{3}\.[\d•*]{3}-[\d•*]{2}/g,
	/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g,
	/(?<!\d)(?:\d{14}|\d{11})(?!\d)/g,
];
const BANK_NUMBERS = /\b(?:ag(?:[êe]ncia)?|conta|c\/c|cc)\b\.?:?\s*\d[\d.\-/]*/gi;
const PARCELA = /\s*[-–(]?\s*\b(?:parcela\s*)?\d{1,2}\s*(?:\/|de)\s*\d{1,2}\b\)?/gi;
const FALLBACK = "Transaction";

/**
 * The bank's text without the other side's CPF, CNPJ, or account number, and without the "3/10"
 * that the app shows on its own.
 */
export function cleanDescription(text: string, isParcela: boolean) {
	const withoutNumbers = [...DOCUMENTS, BANK_NUMBERS].reduce(
		(rest, pattern) => rest.replace(pattern, " "),
		text,
	);
	const rest = isParcela ? withoutNumbers.replace(PARCELA, " ") : withoutNumbers;
	const parts = rest
		.split(/[|\n]|\s+-\s+/)
		.map((part) => part.replace(/\s+/g, " ").replace(/^[\s\-:,]+|[\s\-:,]+$/g, ""))
		.filter(Boolean);
	return parts.join(" - ") || FALLBACK;
}
