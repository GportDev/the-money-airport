import type { PageResult } from "./types";

const SIGN_IN_PATH = /\/ap\/signin|\/account\/login|\/login\b|\/signin\b/;
const SIGN_IN_FORM = 'form[name="signIn"], input#ap_password, input#ap_email';
const BOT_CHECK =
	'#px-captcha, form[action*="validateCaptcha"], #captchacharacters, #cvf-page-content';

/** Runs `read` on the page, unless the store shows a sign-in page or a bot check instead. */
export function readPage<T>(read: () => PageResult<T>): PageResult<T> {
	if (document.querySelector(BOT_CHECK) || /robot or human/i.test(document.title)) {
		return { status: "blocked" };
	}
	if (location.pathname.startsWith("/blocked")) {
		return { status: "blocked" };
	}
	if (SIGN_IN_PATH.test(location.pathname) || document.querySelector(SIGN_IN_FORM)) {
		return { status: "signed_out" };
	}
	try {
		return read();
	} catch (error) {
		return {
			status: "unknown",
			reason: error instanceof Error ? error.message : "Unreadable page",
		};
	}
}

/** Thrown by readers when a page is missing something it always has. */
export function required<T>(value: T | null | undefined, what: string): T {
	if (value === null || value === undefined || value === "") {
		throw new Error(`Could not find ${what}`);
	}
	return value;
}
