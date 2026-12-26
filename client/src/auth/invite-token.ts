const STORAGE_KEY = "household-invite";

/**
 * The invite link carries its token after `#`, which browsers never send to a server. The tab
 * keeps it while the person logs in or signs up, so it stays out of every other URL too.
 */
export function readInviteToken(hash: string) {
	const token = hash.replace(/^#/, "");
	if (token) sessionStorage.setItem(STORAGE_KEY, token);
	return token || sessionStorage.getItem(STORAGE_KEY);
}

export function forgetInviteToken() {
	sessionStorage.removeItem(STORAGE_KEY);
}

export function inviteLink(token: string) {
	return `${window.location.origin}/invite#${token}`;
}
