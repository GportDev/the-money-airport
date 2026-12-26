/** A path inside the app, or "/" for anything a browser would resolve to another site. */
export function safeNextPath(value: string | null) {
	if (!value?.startsWith("/") || !URL.canParse(value, window.location.origin)) {
		return "/";
	}
	const isSameOrigin = new URL(value, window.location.origin).origin === window.location.origin;
	return isSameOrigin ? value : "/";
}

/** An auth page that still knows where to go afterwards. */
export function withNext(path: string, next: string) {
	return next === "/" ? path : `${path}?next=${encodeURIComponent(next)}`;
}
