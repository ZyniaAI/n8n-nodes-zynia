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

	it('accepts a header signed by the gateway itself (interop vector)', () => {
		// Made by the gateway's signDelivery (src/contexts/integrations/infrastructure/signature.ts, 2026-12-08).
		const secret = 'whsec_test_interop';
		const body = '{"event":"message.received","text":"olá 🙂"}';
		const t = 1_765_000_000;
		const one = 't=1765000000,v1=01e4b6baa4d612e05a983b2fd3911a2b8424b51cd4a7f7a70cc5587594a11f9a';
		const rotated =
			't=1765000000,v1=b2cac748c0e1d8becdd2d9b267543ccf940dcb2d38a4d03c263e69a17739b9f0,v1=01e4b6baa4d612e05a983b2fd3911a2b8424b51cd4a7f7a70cc5587594a11f9a';
		expect(verifySignature(secret, one, body, t)).toBe(true);
		expect(verifySignature(secret, one, Buffer.from(body, 'utf8'), t)).toBe(true);
		expect(verifySignature(secret, rotated, body, t)).toBe(true);
		expect(verifySignature('whsec_test_interop_new', rotated, body, t)).toBe(true);
		expect(verifySignature('whsec_other', rotated, body, t)).toBe(false);
	});

	it('signs the bytes of a multi-byte body, as string or as Buffer', () => {
		const body = 'olá 🙂 çãõ';
		const header = `t=${NOW},v1=${sign(SECRET, NOW, body)}`;
		expect(verifySignature(SECRET, header, body, NOW)).toBe(true);
		expect(verifySignature(SECRET, header, Buffer.from(body, 'utf8'), NOW)).toBe(true);
		expect(verifySignature(SECRET, header, Buffer.from(body, 'latin1'), NOW)).toBe(false);
	});

	it('accepts exactly the tolerance, in both directions', () => {
		const old = `t=${NOW - 300},v1=${sign(SECRET, NOW - 300, BODY)}`;
		const future = `t=${NOW + 300},v1=${sign(SECRET, NOW + 300, BODY)}`;
		expect(verifySignature(SECRET, old, BODY, NOW)).toBe(true);
		expect(verifySignature(SECRET, future, BODY, NOW)).toBe(true);
	});

	it('skips a bad v1 and accepts a later good one', () => {
		const bad = sign('whsec_other', NOW, BODY);
		const header = `t=${NOW},v1=${bad},v1=${sign(SECRET, NOW, BODY)}`;
		expect(verifySignature(SECRET, header, BODY, NOW)).toBe(true);
	});

	it('accepts uppercase hex, as the gateway verifier does', () => {
		const header = `t=${NOW},v1=${sign(SECRET, NOW, BODY).toUpperCase()}`;
		expect(verifySignature(SECRET, header, BODY, NOW)).toBe(true);
	});

	it('uses the last t when it is repeated, as the gateway verifier does', () => {
		const v1 = sign(SECRET, NOW, BODY);
		expect(verifySignature(SECRET, `t=1,t=${NOW},v1=${v1}`, BODY, NOW)).toBe(true);
		expect(verifySignature(SECRET, `t=${NOW},t=1,v1=${v1}`, BODY, NOW)).toBe(false);
	});

	it('refuses more than 5 v1 values, even when the good one is among them', () => {
		const good = sign(SECRET, NOW, BODY);
		const others = Array.from({ length: 4 }, (_, i) => `v1=${sign(`whsec_${i}`, NOW, BODY)}`);
		expect(
			verifySignature(SECRET, [`t=${NOW}`, ...others, `v1=${good}`].join(','), BODY, NOW),
		).toBe(true);
		expect(
			verifySignature(SECRET, [`t=${NOW}`, ...others, 'v1=zz', `v1=${good}`].join(','), BODY, NOW),
		).toBe(false);
	});

	it('refuses a header longer than 1024 characters', () => {
		const header = `t=${NOW},v1=${sign(SECRET, NOW, BODY)},x=${'a'.repeat(1024)}`;
		expect(header.length).toBeGreaterThan(1024);
		expect(verifySignature(SECRET, header, BODY, NOW)).toBe(false);
	});
});
