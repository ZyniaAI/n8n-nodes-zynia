/** Why the gateway refuses a webhook URL (its `checkWebhookUrl`, production rules, no localhost exception). */
export type UrlRejection =
	| 'invalid'
	| 'https'
	| 'credentials'
	| 'port'
	| 'local'
	| 'private'
	| 'tooLong';

export type UrlCheck = { ok: true; url: string } | { ok: false; reason: UrlRejection };

const PRIVATE_V4 = [
	/^10\./,
	/^127\./,
	/^0\./,
	/^169\.254\./,
	/^172\.(1[6-9]|2\d|3[01])\./,
	/^192\.168\./,
	/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // CGNAT
];

/** The URL as the gateway stores it (`new URL(x).toString()`); the input itself when it does not parse. */
export function normaliseUrl(raw: string): string {
	try {
		return new URL(raw.trim()).toString();
	} catch {
		return raw;
	}
}

export function checkWebhookUrl(raw: string): UrlCheck {
	let u: URL;
	try {
		u = new URL(raw.trim());
	} catch {
		return { ok: false, reason: 'invalid' };
	}
	const host = u.hostname
		.toLowerCase()
		.replace(/^\[|\]$/g, '')
		.replace(/\.+$/, '');
	const isLocal =
		host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '::1';
	if (u.protocol !== 'https:') return { ok: false, reason: 'https' };
	if (u.username || u.password) return { ok: false, reason: 'credentials' };
	if (u.port && u.port !== '443') return { ok: false, reason: 'port' };
	if (isLocal || host.endsWith('.local') || host.endsWith('.internal'))
		return { ok: false, reason: 'local' };
	if (/^\d+\.\d+\.\d+\.\d+$/.test(host) && PRIVATE_V4.some((re) => re.test(host)))
		return { ok: false, reason: 'private' };
	if (host.includes(':') && (/^f[cd]/.test(host) || /^fe[89a-f]/.test(host) || host === '::'))
		return { ok: false, reason: 'private' };
	// IPv4 inside IPv6 (mapped, compatible, NAT64, 6to4, Teredo) reaches private ranges too.
	if (
		host.includes(':') &&
		(host.startsWith('::ffff:') ||
			/^::[0-9a-f]{1,4}(:[0-9a-f]{1,4})?$/.test(host) ||
			host.startsWith('64:ff9b:') ||
			host.startsWith('2002:') ||
			/^2001:(0:|:)/.test(host))
	)
		return { ok: false, reason: 'private' };
	if (raw.length > 2048) return { ok: false, reason: 'tooLong' };
	return { ok: true, url: u.toString() };
}
