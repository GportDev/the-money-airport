import { required } from "../../page-check";
import { cents, clean, lastFour, longDate } from "../../parse";
import { orderNumberIn } from "./order-number";
import type { AmazonPayment } from "./types";

const DATA_ROUTE = "/payments-portal/data/iris/live/v1/data/manage/get-transactions";
const STORE_CREDIT = /gift card|points|store credit|account balance/i;
const EMPTY_TEXT = /don.t have any transactions/i;
const FORM = 'form:has(input[name="ppw-widgetState"])';
const NEXT_BUTTON = 'input[type="submit"][name^="ppw-widgetEvent:DefaultNextPageNavigationEvent"]';

type PaymentsPage = { payments: AmazonPayment[]; next: (() => Promise<PaymentsPage>) | null };

/** The payment shapes Amazon puts in the page's JSON. Every field is checked before use. */
type JsonPayment = {
	formattedAmount?: string;
	formattedDate?: string;
	statusInfo?: { label?: string };
	orderData?: { orderDisplayString?: string }[];
	paymentMethodDisplayStringData?: {
		paymentMethodName?: string;
		paymentMethodNumber?: { lastDigits?: string };
	};
};
type PaymentsState = {
	props: {
		pageProps: {
			token?: string;
			request?: { locale?: string; widgetName?: string };
			state: {
				transactionResponseState: {
					visibleTransactionResponse: { transactionList: JsonPayment[] };
					hasMore?: boolean;
					lastEvaluatedPageKey?: string;
				};
			};
		};
	};
};

/** Amazon's own id for the signed-in customer, used only to tell two accounts apart. */
export function customerIdOf(page: Document) {
	const match = page.documentElement.innerHTML.match(
		/customerI[dD]["']?\s*[:=]\s*["'](A[A-Z0-9]{9,})["']/,
	);
	return required(match?.[1], "the Amazon account");
}

/** Reads payments back to `since`, waiting `delayMs` before each further page. */
export async function readPayments(page: Document, since: string, delayMs: number) {
	const payments: AmazonPayment[] = [];
	let current: PaymentsPage | null = parsePaymentsPage(page);
	while (current) {
		payments.push(...current.payments);
		const oldest = current.payments.at(-1);
		if (!current.next || (oldest && oldest.date < since)) {
			break;
		}
		await new Promise((resolve) => setTimeout(resolve, delayMs));
		current = await current.next();
	}
	return payments.filter((payment) => payment.date >= since);
}

function parsePaymentsPage(page: Document): PaymentsPage {
	const form = page.querySelector<HTMLFormElement>(FORM);
	if (form) {
		return parseForm(form);
	}
	const data = page.querySelector("script#__NEXT_DATA__")?.textContent;
	if (data) {
		return parseData(JSON.parse(data) as PaymentsState);
	}
	if (EMPTY_TEXT.test(page.body.textContent ?? "")) {
		return { payments: [], next: null };
	}
	throw new Error("Could not find the payments list");
}

function parseData(data: PaymentsState): PaymentsPage {
	const { state, token, request } = data.props.pageProps;
	const response = state.transactionResponseState;
	const nextKey = response.hasMore ? response.lastEvaluatedPageKey : undefined;
	return {
		payments: response.visibleTransactionResponse.transactionList.flatMap(fromJson),
		next:
			nextKey && token
				? () => fetchDataPage(token, nextKey, request?.locale ?? "en_US", request?.widgetName)
				: null,
	};
}

async function fetchDataPage(
	token: string,
	startKey: string,
	locale: string,
	widgetName = "ViewTransactions",
): Promise<PaymentsPage> {
	const response = await fetch(DATA_ROUTE, {
		method: "POST",
		headers: {
			Accept: "application/json",
			"Content-Type": "application/json",
			"x-amzn-upx-token": token,
		},
		body: JSON.stringify({
			type: "GetTransactions",
			locale,
			exclusiveStartKey: startKey,
			widgetName,
		}),
	});
	const body = (await response.json()) as {
		displayResponse?: { transactionsList?: JsonPayment[]; lastEvaluatedKey?: string };
	};
	const list = required(body.displayResponse?.transactionsList, "the next page of payments");
	const nextKey = body.displayResponse?.lastEvaluatedKey;
	return {
		payments: list.flatMap(fromJson),
		next:
			nextKey && list.length > 0 ? () => fetchDataPage(token, nextKey, locale, widgetName) : null,
	};
}

function fromJson(row: JsonPayment): AmazonPayment[] {
	const label = required(row.statusInfo?.label, "a payment's status");
	if (!/^(charged|refunded)$/i.test(label)) {
		return [];
	}
	const method = row.paymentMethodDisplayStringData;
	const digits = method?.paymentMethodNumber?.lastDigits ?? "";
	return [
		{
			amount: required(cents(row.formattedAmount), "a payment's amount"),
			date: required(longDate(row.formattedDate), "a payment's date"),
			cardLast4: /^\d{4}$/.test(digits) ? digits : null,
			isStoreCredit: STORE_CREDIT.test(method?.paymentMethodName ?? ""),
			orderNumbers: distinct((row.orderData ?? []).map((order) => order.orderDisplayString)),
		},
	];
}

function parseForm(form: HTMLFormElement): PaymentsPage {
	const payments = [...form.querySelectorAll("div.apx-transaction-date-container")].flatMap(
		(heading) => {
			const date = required(longDate(heading.textContent), "a payment's date");
			const rows = heading.nextElementSibling?.querySelectorAll(
				"div.apx-transactions-line-item-component-container",
			);
			return [...required(rows, "the payments of a day")]
				.filter((row) => row.childElementCount > 0 && !isPending(row))
				.map((row) => fromRow(row, date));
		},
	);
	const state = form.querySelector<HTMLInputElement>('input[name="ppw-widgetState"]');
	const encoding = form.querySelector<HTMLInputElement>('input[name="ie"]');
	const button = form.querySelector<HTMLInputElement>(NEXT_BUTTON);
	const next =
		state && encoding && button
			? new URLSearchParams({
					"ppw-widgetState": state.value,
					ie: encoding.value,
					[button.name]: "",
				})
			: null;
	return { payments, next: next && (() => fetchFormPage(next)) };
}

async function fetchFormPage(body: URLSearchParams): Promise<PaymentsPage> {
	const response = await fetch(location.pathname, { method: "POST", body });
	return parsePaymentsPage(new DOMParser().parseFromString(await response.text(), "text/html"));
}

function isPending(row: Element) {
	return [...row.querySelectorAll("span")].some((span) => clean(span.textContent) === "Pending");
}

function fromRow(row: Element, date: string): AmazonPayment {
	const method = clean(row.querySelector("span.a-size-base")?.textContent);
	const orders = [...row.querySelectorAll(".a-span12")].map((cell) => cell.textContent);
	return {
		amount: required(cents(row.querySelector("span.a-size-base-plus")?.textContent), "an amount"),
		date,
		cardLast4: lastFour(method),
		isStoreCredit: STORE_CREDIT.test(method),
		orderNumbers: distinct(orders),
	};
}

function distinct(texts: (string | null | undefined)[]) {
	return [...new Set(texts.flatMap((text) => orderNumberIn(text) ?? []))];
}
