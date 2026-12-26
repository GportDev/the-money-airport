import { browser } from "wxt/browser";
import { APP_ORIGIN } from "./config";
import type { BackgroundMessage } from "./messages";
import type { SyncProblem } from "./types";

export function send<T>(message: BackgroundMessage): Promise<T> {
	return browser.runtime.sendMessage(message);
}

export function element<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	properties: Partial<HTMLElementTagNameMap[K]> = {},
	children: (Node | string)[] = [],
) {
	const node = Object.assign(document.createElement(tag), properties);
	node.append(...children);
	return node;
}

export function problemText(problem: SyncProblem, store: string) {
	switch (problem) {
		case "signed_out":
			return `Sign in to ${store}, then try again`;
		case "blocked":
			return `${store} wants to confirm you are a person. Open it, then try again`;
		case "other_account":
			return `This browser is signed in to another ${store} account. Add that one, or switch back`;
		case "app_signed_out":
			return "Sign in to Money Airport";
		case "failed":
			return "The last sync failed";
	}
}

export function appLink(text: string) {
	return element("a", {
		href: `${APP_ORIGIN}/transactions?tab=retail`,
		target: "_blank",
		textContent: text,
	});
}
