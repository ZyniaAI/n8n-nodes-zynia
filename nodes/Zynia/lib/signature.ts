import { createHmac, timingSafeEqual } from 'crypto';

/** The gateway's replay window (README, "Receber eventos"). */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

/** The gateway's cap on `v1` values (MAX_SIGNATURES): a rotation sends two, more is refused unchecked. */
export const MAX_SIGNATURES = 5;
/** A real header is about 150 characters; a longer one is refused before it is parsed. */
export const MAX_HEADER_LENGTH = 1024;

/**
 * Checks X-Zynia-Signature: `t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`.
 * During a secret rotation the header carries two `v1`; either one is enough.
 */
export function verifySignature(
	secret: string,
	header: string | undefined,
	rawBody: Buffer | string,
	nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
	if (!secret || !header || header.length > MAX_HEADER_LENGTH) return false;
	let timestamp: number | undefined;
	let v1Count = 0;
	const signatures: Buffer[] = [];
	for (const part of header.split(',')) {
		const at = part.indexOf('=');
		if (at < 0) continue;
		const key = part.slice(0, at).trim();
		const value = part.slice(at + 1).trim();
		if (key === 't' && /^\d+$/.test(value)) timestamp = Number(value);
		else if (key === 'v1' && value) {
			v1Count++;
			// Hex of either case, as the gateway's verifier takes it.
			if (/^[0-9a-fA-F]{64}$/.test(value)) signatures.push(Buffer.from(value, 'hex'));
		}
	}
	if (timestamp === undefined || signatures.length === 0 || v1Count > MAX_SIGNATURES) return false;
	if (Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;
	const body = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;
	const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest();
	return signatures.some((s) => timingSafeEqual(s, expected));
}
