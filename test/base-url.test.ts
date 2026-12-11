import { describe, expect, it } from 'vitest';
import { gatewayBaseUrl, goesOverHttps } from '../nodes/Zynia/lib/base-url';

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
			'https:gw.test',
			'https:/gw.test',
			'https:\\\\gw.test',
			'https://user:pw@gw.test',
			'https://user@gw.test',
			'https://gw.test?x=1',
			'https://gw.test/#f',
			'',
			undefined,
			null,
			42,
		])
			expect(gatewayBaseUrl(raw), String(raw)).toBeUndefined();
	});
});

describe('goesOverHttps', () => {
	it('accepts HTTPS targets, absolute or relative to an HTTPS base', () => {
		expect(goesOverHttps({ url: '/v1/webhooks', baseURL: 'https://gw.test' })).toBe(true);
		expect(goesOverHttps({ url: 'https://gw.test/v1/contacts/lookup' })).toBe(true);
		expect(goesOverHttps({ uri: 'https://gw.test/v1/media' })).toBe(true);
	});

	it('refuses a target that resolves to another protocol', () => {
		expect(goesOverHttps({ url: 'http://gw.test/v1/webhooks' })).toBe(false);
		expect(goesOverHttps({ uri: 'http://gw.test/v1/webhooks' })).toBe(false);
		expect(goesOverHttps({ url: '/v1/webhooks', baseURL: 'http://gw.test' })).toBe(false);
		// An absolute URL wins over the base, as in the HTTP client.
		expect(goesOverHttps({ url: 'http://other.test/x', baseURL: 'https://gw.test' })).toBe(false);
	});

	it('leaves a target it cannot resolve to the Base URL check', () => {
		expect(goesOverHttps({ url: '/v1/webhooks' })).toBe(true);
		expect(goesOverHttps({})).toBe(true);
	});
});
