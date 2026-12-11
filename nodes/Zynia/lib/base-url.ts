/** What a refused Base URL is answered with, by the nodes and by the credential test. */
export const BASE_URL_NOT_HTTPS = 'The Base URL of the Zynia API credential must use HTTPS';
export const BASE_URL_HELP =
	'The API key is only sent over HTTPS. Set the Base URL to an https:// address, for example https://gateway.zynia.io.';

/**
 * The credential's Base URL without outer spaces or trailing slashes, or undefined when it is
 * not an HTTPS URL: over plain HTTP the API key would travel in the clear.
 */
export function gatewayBaseUrl(raw: unknown): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const base = raw.trim().replace(/\/+$/, '');
	// `new URL` also takes "https:host" and "https:\\host"; the HTTP client may not read them the same way.
	if (!/^https:\/\/[^/\\]/i.test(base)) return undefined;
	let url: URL;
	try {
		url = new URL(base);
	} catch {
		return undefined;
	}
	// The path of each request is appended to the base, so a query or a fragment would swallow it,
	// and a username would replace the API key with Basic authentication.
	if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
		return undefined;
	return base;
}

/** What a request that is not HTTPS itself is answered with (the HTTP Request node, with any URL). */
export const REQUEST_NOT_HTTPS =
	'The Zynia API key is only sent over HTTPS, and this request uses another protocol';

/**
 * False when the request resolves to a protocol other than HTTPS. A target that cannot be
 * resolved (no absolute URL and no base) counts as fine: the Base URL check covers the nodes.
 */
export function goesOverHttps(request: {
	url?: unknown;
	uri?: unknown;
	baseURL?: unknown;
}): boolean {
	const target = request.url ?? request.uri;
	if (typeof target !== 'string') return true;
	try {
		const base =
			typeof request.baseURL === 'string' && request.baseURL ? request.baseURL : undefined;
		return new URL(target, base).protocol === 'https:';
	} catch {
		return true;
	}
}
