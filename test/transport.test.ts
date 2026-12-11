import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { zyniaRequest } from '../nodes/Zynia/transport';
import { fakeContext } from './helpers/context';

describe('zyniaRequest', () => {
	it('calls /v1 on the credential base URL, with JSON and the full response', async () => {
		const ctx = fakeContext({
			answers: [{ statusCode: 200, body: { data: [] }, headers: { 'x-a': '1' } }],
		});
		const res = await zyniaRequest.call(ctx as never, 'GET', '/phone-numbers', { qs: { a: 1 } });
		expect(res).toEqual({ status: 200, body: { data: [] }, headers: { 'x-a': '1' } });
		expect(ctx.helpers.httpRequestWithAuthentication).toHaveBeenCalledWith(
			'zyniaApi',
			expect.anything(),
		);
		expect(ctx.calls[0]).toMatchObject({
			method: 'GET',
			baseURL: 'https://gw.test',
			url: '/v1/phone-numbers',
			qs: { a: 1 },
			json: true,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
		});
	});

	it('makes no request when the Base URL is not HTTPS', async () => {
		const ctx = fakeContext({ credentials: { apiKey: 'zgw_test', baseUrl: 'http://gw.test' } });
		const error = await zyniaRequest
			.call(ctx as never, 'GET', '/phone-numbers', { itemIndex: 3 })
			.catch((e) => e);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('The Base URL of the Zynia API credential must use HTTPS');
		expect(error.description).toContain('https://gateway.zynia.io');
		expect(error.context.itemIndex).toBe(3);
		expect(ctx.calls).toHaveLength(0);
	});

	it('returns an allowed error status instead of throwing', async () => {
		const ctx = fakeContext({
			answers: [{ statusCode: 404, body: { error: { code: 'webhook_not_found' } } }],
		});
		const res = await zyniaRequest.call(ctx as never, 'GET', '/webhooks/x', { allow: [404] });
		expect(res.status).toBe(404);
	});

	it('throws a NodeApiError with the readable message', async () => {
		const ctx = fakeContext({
			answers: [
				{
					statusCode: 403,
					body: { error: { type: 'GatewayError', code: 'insufficient_scope', message: 'no' } },
				},
			],
		});
		const error = await zyniaRequest
			.call(ctx as never, 'GET', '/phone-numbers', { itemIndex: 2 })
			.catch((e) => e);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('This API key only allows webhooks');
		expect(error.description).toContain('Full access');
		expect(error.httpCode).toBe('403');
	});
});
