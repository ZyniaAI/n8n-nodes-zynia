import { createHmac } from 'crypto';
import { describe, expect, it } from 'vitest';
import { verifySignature } from '../nodes/Zynia/lib/signature';

const SECRET = 'whsec_test_only';
const BODY = '{"object":"whatsapp_business_account","entry":[]}';
const NOW = 1_765_000_000;
const sign = (secret: string, t: number, body: string) =>
	createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');

describe('verifySignature', () => {
	it('accepts a valid signature', () => {
		const header = `t=${NOW},v1=${sign(SECRET, NOW, BODY)}`;
		expect(verifySignature(SECRET, header, Buffer.from(BODY), NOW)).toBe(true);
	});

	it('accepts either v1 during a secret rotation', () => {
		const header = `t=${NOW},v1=${sign('whsec_new', NOW, BODY)},v1=${sign(SECRET, NOW, BODY)}`;
		expect(verifySignature(SECRET, header, BODY, NOW)).toBe(true);
	});

	it('rejects a tampered body, a wrong secret and a stale timestamp', () => {
		const header = `t=${NOW},v1=${sign(SECRET, NOW, BODY)}`;
		expect(verifySignature(SECRET, header, BODY + ' ', NOW)).toBe(false);
		expect(verifySignature('whsec_other', header, BODY, NOW)).toBe(false);
		expect(verifySignature(SECRET, header, BODY, NOW + 301)).toBe(false);
		expect(verifySignature(SECRET, header, BODY, NOW - 301)).toBe(false);
	});

	it('rejects missing or malformed headers and an empty secret', () => {
		const v1 = sign(SECRET, NOW, BODY);
		expect(verifySignature(SECRET, undefined, BODY, NOW)).toBe(false);
		expect(verifySignature(SECRET, '', BODY, NOW)).toBe(false);
		expect(verifySignature(SECRET, `v1=${v1}`, BODY, NOW)).toBe(false);
		expect(verifySignature(SECRET, `t=abc,v1=${v1}`, BODY, NOW)).toBe(false);
		expect(verifySignature(SECRET, `t=${NOW},v1=XYZ`, BODY, NOW)).toBe(false);
		expect(verifySignature('', `t=${NOW},v1=${v1}`, BODY, NOW)).toBe(false);
	});
});
