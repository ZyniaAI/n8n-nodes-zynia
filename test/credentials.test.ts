import { describe, expect, it } from 'vitest';
import { ZyniaApi } from '../credentials/ZyniaApi.credentials';

describe('ZyniaApi credential', () => {
	const cred = new ZyniaApi();

	it('sends the key as a bearer token, keeping the other headers', async () => {
		expect(cred.name).toBe('zyniaApi');
		const request = await cred.authenticate(
			{ apiKey: 'zgw_test', baseUrl: 'https://gw.test/' },
			{ url: '/v1/webhooks', headers: { 'Idempotency-Key': 'k' } },
		);
		expect(request).toEqual({
			url: '/v1/webhooks',
			headers: { 'Idempotency-Key': 'k', Authorization: 'Bearer zgw_test' },
		});
	});

	it('does not attach the key when the Base URL is not HTTPS', async () => {
		const request = { url: '/v1/webhooks', headers: {} };
		await expect(
			cred.authenticate({ apiKey: 'zgw_test', baseUrl: 'http://gw.test' }, request),
		).rejects.toThrow('The Base URL of the Zynia API credential must use HTTPS');
		expect(request.headers).toEqual({});
	});

	it('hides the key and defaults the base URL', () => {
		const key = cred.properties.find((p) => p.name === 'apiKey')!;
		const base = cred.properties.find((p) => p.name === 'baseUrl')!;
		expect(key.typeOptions?.password).toBe(true);
		expect(base.default).toBe('https://gateway.zynia.io');
	});

	it('tests with GET /v1/webhooks, which both key scopes can call', () => {
		expect(cred.test.request).toMatchObject({ url: '/v1/webhooks', method: 'GET' });
	});
});
