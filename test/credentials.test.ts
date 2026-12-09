import { describe, expect, it } from 'vitest';
import { ZyniaApi } from '../credentials/ZyniaApi.credentials';

describe('ZyniaApi credential', () => {
	const cred = new ZyniaApi();

	it('sends the key as a bearer token', () => {
		expect(cred.name).toBe('zyniaApi');
		expect(cred.authenticate).toEqual({
			type: 'generic',
			properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
		});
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
