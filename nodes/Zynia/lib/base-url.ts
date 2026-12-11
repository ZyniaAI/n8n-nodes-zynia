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
	try {
		return new URL(base).protocol === 'https:' ? base : undefined;
	} catch {
		return undefined;
	}
}
