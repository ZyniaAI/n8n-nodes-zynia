import { describe, expect, it } from 'vitest';
import { gatewayBaseUrl } from '../nodes/Zynia/lib/base-url';

describe('gatewayBaseUrl', () => {
	it('returns an HTTPS URL without trailing slashes or outer spaces', () => {
		expect(gatewayBaseUrl('https://gateway.zynia.io')).toBe('https://gateway.zynia.io');
		expect(gatewayBaseUrl(' https://gw.test// ')).toBe('https://gw.test');
		expect(gatewayBaseUrl('HTTPS://gw.test/prefix/')).toBe('HTTPS://gw.test/prefix');
	});

	it('refuses anything that is not an HTTPS URL', () => {
		for (const raw of [
			'http://gateway.zynia.io',
			'http://localhost:8787',
			'gateway.zynia.io',
			'ftp://gw.test',
			'https://',
			'',
			undefined,
			null,
			42,
		])
			expect(gatewayBaseUrl(raw), String(raw)).toBeUndefined();
	});
});
