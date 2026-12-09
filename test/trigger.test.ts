import { createHmac } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { ZyniaTrigger } from '../nodes/Zynia/ZyniaTrigger.node';
import { fakeContext } from './helpers/context';

const trigger = new ZyniaTrigger();
const hooks = trigger.webhookMethods.default;
const URL_NOW = 'https://n8n.test/webhook/abc/webhook';

describe('checkExists', () => {
	it('is false without a stored subscription', async () => {
		const ctx = fakeContext({ params: { events: ['messages'] } });
		expect(await hooks.checkExists.call(ctx as never)).toBe(false);
		expect(ctx.calls).toHaveLength(0);
	});

	it('is true when the subscription has the same URL and events', async () => {
		const ctx = fakeContext({
			params: { events: ['statuses', 'messages'] },
			staticData: { webhookId: 'wh_1', webhookSecret: 's' },
			answers: [
				{ statusCode: 200, body: { id: 'wh_1', url: URL_NOW, events: ['messages', 'statuses'] } },
			],
		});
		expect(await hooks.checkExists.call(ctx as never)).toBe(true);
		expect(ctx.calls[0]).toMatchObject({ method: 'GET', url: '/v1/webhooks/wh_1' });
	});

	it('drops a subscription whose events changed', async () => {
		const ctx = fakeContext({
			params: { events: ['messages'] },
			staticData: { webhookId: 'wh_1', webhookSecret: 's' },
			answers: [
				{ statusCode: 200, body: { id: 'wh_1', url: URL_NOW, events: ['statuses'] } },
				{ statusCode: 204 },
			],
		});
		expect(await hooks.checkExists.call(ctx as never)).toBe(false);
		expect(ctx.calls[1]).toMatchObject({ method: 'DELETE', url: '/v1/webhooks/wh_1' });
		expect(ctx.staticData).toEqual({});
	});

	it('is false on 404 and forgets the id', async () => {
		const ctx = fakeContext({
			params: { events: ['messages'] },
			staticData: { webhookId: 'wh_1', webhookSecret: 's' },
			answers: [{ statusCode: 404, body: { error: { code: 'webhook_not_found' } } }],
		});
		expect(await hooks.checkExists.call(ctx as never)).toBe(false);
		expect(ctx.staticData).toEqual({});
	});
});

describe('create', () => {
	it('subscribes the node URL and keeps id and secret', async () => {
		const ctx = fakeContext({
			params: { events: ['messages', 'contact.opted_out'] },
			workflowName: 'x'.repeat(120),
			answers: [
				{ statusCode: 201, body: { id: 'wh_9', secret: 'whsec_abc', url: URL_NOW, events: [] } },
			],
		});
		expect(await hooks.create.call(ctx as never)).toBe(true);
		expect(ctx.calls[0]).toMatchObject({
			method: 'POST',
			url: '/v1/webhooks',
			body: { url: URL_NOW, events: ['messages', 'contact.opted_out'] },
		});
		expect((ctx.calls[0]!.body as { description: string }).description).toHaveLength(100);
		expect(ctx.staticData).toEqual({ webhookId: 'wh_9', webhookSecret: 'whsec_abc' });
	});

	it('refuses a URL that is not public HTTPS, before calling the gateway', async () => {
		const ctx = fakeContext({
			params: { events: ['messages'] },
			webhookUrl: 'http://localhost:5678/webhook/abc/webhook',
		});
		await expect(hooks.create.call(ctx as never)).rejects.toThrow(/public HTTPS URL/);
		expect(ctx.calls).toHaveLength(0);
	});

	it('refuses an empty event list', async () => {
		const ctx = fakeContext({ params: { events: [] } });
		await expect(hooks.create.call(ctx as never)).rejects.toThrow(/at least one event/);
	});
});

describe('delete', () => {
	it('unsubscribes, tolerates 404 and clears the static data', async () => {
		for (const statusCode of [204, 404]) {
			const ctx = fakeContext({
				staticData: { webhookId: 'wh_1', webhookSecret: 's' },
				answers: [{ statusCode }],
			});
			expect(await hooks.delete.call(ctx as never)).toBe(true);
			expect(ctx.calls[0]).toMatchObject({ method: 'DELETE', url: '/v1/webhooks/wh_1' });
			expect(ctx.staticData).toEqual({});
		}
	});
});

describe('webhook', () => {
	const SECRET = 'whsec_abc';
	const body = { object: 'whatsapp_business_account', entry: [{ id: '1', changes: [] }] };
	const raw = JSON.stringify(body);

	const delivery = (signature: string | undefined, secret = SECRET) => {
		const response = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
		const headers: Record<string, string> = {
			'x-zynia-event-id': 'evt_1',
			'x-zynia-event-field': 'messages',
			'x-zynia-delivery-id': 'dlv_1',
			'x-zynia-attempt': '1',
		};
		if (signature) headers['x-zynia-signature'] = signature;
		const ctx = {
			...fakeContext({ staticData: secret ? { webhookId: 'wh_1', webhookSecret: secret } : {} }),
			getRequestObject: () => ({ rawBody: Buffer.from(raw), readRawBody: vi.fn() }),
			getResponseObject: () => response,
			getHeaderData: () => headers,
			getBodyData: () => body,
		};
		return { ctx, response };
	};
	const now = () => Math.floor(Date.now() / 1000);
	const sign = (t: number) =>
		`t=${t},v1=${createHmac('sha256', SECRET).update(`${t}.${raw}`).digest('hex')}`;

	it('emits the body as it came, plus _zynia', async () => {
		const { ctx } = delivery(sign(now()));
		const out = await trigger.webhook.call(ctx as never);
		expect(out.workflowData).toEqual([
			[
				{
					json: {
						...body,
						_zynia: {
							event_id: 'evt_1',
							event_field: 'messages',
							delivery_id: 'dlv_1',
							attempt: 1,
						},
					},
				},
			],
		]);
	});

	it.each([
		['no signature', undefined, SECRET],
		['a bad signature', 't=1,v1=' + '0'.repeat(64), SECRET],
		['no stored secret', 'computed', ''],
	])('answers 401 with %s and starts nothing', async (_label, signature, secret) => {
		const { ctx, response } = delivery(signature === 'computed' ? sign(now()) : signature, secret);
		const out = await trigger.webhook.call(ctx as never);
		expect(out).toEqual({ noWebhookResponse: true });
		expect(response.status).toHaveBeenCalledWith(401);
	});
});
