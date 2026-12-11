import { createHmac } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { ZyniaTrigger } from '../nodes/Zynia/ZyniaTrigger.node';
import { NodeOperationError } from 'n8n-workflow';
import { fakeContext } from './helpers/context';

const trigger = new ZyniaTrigger();
const hooks = trigger.webhookMethods.default;
const URL_NOW = 'https://n8n.test/webhook/abc/webhook';
const URL_TEST = 'https://n8n.test/webhook-test/abc/webhook';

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

	it('compares URLs as the gateway stores them (host case, default port)', async () => {
		const ctx = fakeContext({
			params: { events: ['messages'] },
			webhookUrl: 'https://N8N.test:443/webhook/abc/webhook',
			staticData: { webhookId: 'wh_1', webhookSecret: 's' },
			answers: [{ statusCode: 200, body: { id: 'wh_1', url: URL_NOW, events: ['messages'] } }],
		});
		expect(await hooks.checkExists.call(ctx as never)).toBe(true);
		expect(ctx.calls).toHaveLength(1);
	});

	it('drops a subscription whose URL changed, in the same mode', async () => {
		const ctx = fakeContext({
			params: { events: ['messages'] },
			staticData: { testWebhookId: 'wh_t', testWebhookSecret: 'ts' },
			mode: 'manual',
			answers: [
				{
					statusCode: 200,
					body: {
						id: 'wh_t',
						url: 'https://old.test/webhook-test/x/webhook',
						events: ['messages'],
					},
				},
				{ statusCode: 204 },
			],
		});
		expect(await hooks.checkExists.call(ctx as never)).toBe(false);
		expect(ctx.calls[1]).toMatchObject({ method: 'DELETE', url: '/v1/webhooks/wh_t' });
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

describe('test mode (manual) next to production', () => {
	const production = { webhookId: 'wh_prod', webhookSecret: 'prod_secret' };

	it('checkExists leaves the production subscription alone', async () => {
		const ctx = fakeContext({
			params: { events: ['messages'] },
			staticData: { ...production },
			mode: 'manual',
		});
		expect(await hooks.checkExists.call(ctx as never)).toBe(false);
		expect(ctx.calls).toHaveLength(0);
		expect(ctx.staticData).toEqual(production);
	});

	it('create keeps its own id, secret and URL', async () => {
		const ctx = fakeContext({
			params: { events: ['messages'] },
			staticData: { ...production },
			mode: 'manual',
			webhookUrl: URL_TEST,
			answers: [{ statusCode: 201, body: { id: 'wh_test', secret: 'test_secret' } }],
		});
		expect(await hooks.create.call(ctx as never)).toBe(true);
		expect(ctx.staticData).toEqual({
			...production,
			testWebhookId: 'wh_test',
			testWebhookSecret: 'test_secret',
			testWebhookUrl: URL_TEST,
		});
	});

	it('delete removes only the test subscription', async () => {
		const ctx = fakeContext({
			staticData: { ...production, testWebhookId: 'wh_test', testWebhookSecret: 'test_secret' },
			mode: 'manual',
			answers: [{ statusCode: 204 }],
		});
		expect(await hooks.delete.call(ctx as never)).toBe(true);
		expect(ctx.calls).toHaveLength(1);
		expect(ctx.calls[0]).toMatchObject({ method: 'DELETE', url: '/v1/webhooks/wh_test' });
		expect(ctx.staticData).toEqual(production);
	});

	// n8n (3.5: TestWebhooks.deactivateWebhooks, ActiveWorkflowManager) deletes both test and
	// production webhooks with mode 'internal'; only the hook's URL tells them apart.
	const test = {
		testWebhookId: 'wh_test',
		testWebhookSecret: 'test_secret',
		testWebhookUrl: URL_TEST,
	};

	it("delete of a test webhook in mode 'internal' removes only the test subscription", async () => {
		const ctx = fakeContext({
			staticData: { ...production, ...test },
			mode: 'internal',
			webhookUrl: URL_TEST,
			answers: [{ statusCode: 204 }],
		});
		expect(await hooks.delete.call(ctx as never)).toBe(true);
		expect(ctx.calls).toHaveLength(1);
		expect(ctx.calls[0]).toMatchObject({ method: 'DELETE', url: '/v1/webhooks/wh_test' });
		expect(ctx.staticData).toEqual(production);
	});

	it("delete of a test webhook in mode 'internal' works without a production subscription", async () => {
		const ctx = fakeContext({
			staticData: { ...test },
			mode: 'internal',
			webhookUrl: URL_TEST,
			answers: [{ statusCode: 204 }],
		});
		await hooks.delete.call(ctx as never);
		expect(ctx.calls[0]).toMatchObject({ method: 'DELETE', url: '/v1/webhooks/wh_test' });
		expect(ctx.staticData).toEqual({});
	});

	it('delete of a test webhook matches its URL as the gateway stores it', async () => {
		const ctx = fakeContext({
			staticData: { ...production, ...test },
			mode: 'internal',
			webhookUrl: 'https://N8N.test:443/webhook-test/abc/webhook',
			answers: [{ statusCode: 204 }],
		});
		await hooks.delete.call(ctx as never);
		expect(ctx.calls[0]).toMatchObject({ url: '/v1/webhooks/wh_test' });
		expect(ctx.staticData).toEqual(production);
	});

	// When create throws, n8n deletes the test webhook right away, in 'internal' mode, on the
	// workflow's live static data (the production keys of an active workflow included).
	it('a failed test create, then its delete, leaves the production subscription alone', async () => {
		const staticData = { ...production };
		const create = fakeContext({
			params: { events: [] },
			staticData,
			mode: 'manual',
			webhookUrl: URL_TEST,
		});
		await expect(hooks.create.call(create as never)).rejects.toThrow(/at least one event/);
		const del = fakeContext({ staticData, mode: 'internal', webhookUrl: URL_TEST });
		expect(await hooks.delete.call(del as never)).toBe(true);
		expect(del.calls).toHaveLength(0);
		expect(staticData).toEqual(production);
	});

	// checkExists can throw too (the GET fails); n8n then deletes the test webhook in 'internal'
	// mode on the live static data, so the test URL marker has to be stored before the GET.
	it('a failed test checkExists, then its delete, removes the test subscription only', async () => {
		const staticData: Record<string, unknown> = { ...production, testWebhookId: 'wh_test' };
		const check = fakeContext({
			params: { events: ['messages'] },
			staticData,
			mode: 'manual',
			webhookUrl: URL_TEST,
			answers: [{ statusCode: 500, body: { error: 'internal_error' } }],
		});
		await expect(hooks.checkExists.call(check as never)).rejects.toThrow();
		const del = fakeContext({
			staticData,
			mode: 'internal',
			webhookUrl: URL_TEST,
			answers: [{ statusCode: 204 }],
		});
		expect(await hooks.delete.call(del as never)).toBe(true);
		expect(del.calls).toHaveLength(1);
		expect(del.calls[0]).toMatchObject({ method: 'DELETE', url: '/v1/webhooks/wh_test' });
		expect(staticData).toEqual(production);
	});

	it("delete in production (mode 'internal') leaves the test subscription alone", async () => {
		const ctx = fakeContext({
			staticData: { ...production, ...test },
			mode: 'internal',
			answers: [{ statusCode: 204 }],
		});
		await hooks.delete.call(ctx as never);
		expect(ctx.calls[0]).toMatchObject({ url: '/v1/webhooks/wh_prod' });
		expect(ctx.staticData).toEqual(test);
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

	it.each([
		['port', 'https://n8n.test:5678/webhook/abc/webhook', /HTTPS on port 443/],
		['credentials', 'https://user:pw@n8n.test/webhook/abc/webhook', /username or password/],
		['private', 'https://192.168.0.10/webhook/abc/webhook', /public HTTPS URL/],
		['invalid', 'not a url', /public HTTPS URL/],
	])(
		'explains a URL the gateway would refuse (%s), before calling it',
		async (_l, url, message) => {
			const ctx = fakeContext({ params: { events: ['messages'] }, webhookUrl: url });
			const error = await hooks.create.call(ctx as never).catch((e: unknown) => e);
			expect(error).toBeInstanceOf(NodeOperationError);
			expect((error as NodeOperationError).message).toMatch(message);
			expect((error as NodeOperationError).description).toMatch(/WEBHOOK_URL|tunnel/);
			expect(ctx.calls).toHaveLength(0);
		},
	);

	it('subscribes the URL the way the gateway stores it', async () => {
		const ctx = fakeContext({
			params: { events: ['messages'] },
			webhookUrl: 'https://N8N.test:443/webhook/abc/webhook',
			answers: [{ statusCode: 201, body: { id: 'wh_9', secret: 's' } }],
		});
		await hooks.create.call(ctx as never);
		expect((ctx.calls[0]!.body as { url: string }).url).toBe(URL_NOW);
	});

	it('refuses an empty event list', async () => {
		const ctx = fakeContext({ params: { events: [] } });
		await expect(hooks.create.call(ctx as never)).rejects.toThrow(/at least one event/);
	});
});

describe('delete', () => {
	it('unsubscribes, treats 404 and a revoked key (401, 403) as gone, and clears the static data', async () => {
		for (const statusCode of [204, 404, 401, 403]) {
			const ctx = fakeContext({
				staticData: { webhookId: 'wh_1', webhookSecret: 's' },
				answers: [{ statusCode }],
			});
			expect(await hooks.delete.call(ctx as never)).toBe(true);
			expect(ctx.calls[0]).toMatchObject({ method: 'DELETE', url: '/v1/webhooks/wh_1' });
			expect(ctx.staticData).toEqual({});
		}
	});

	it('keeps the subscription id when the Base URL is not HTTPS, so a fixed credential can remove it', async () => {
		const ctx = fakeContext({
			staticData: { webhookId: 'wh_1', webhookSecret: 's' },
			credentials: { apiKey: 'zgw_test', baseUrl: 'http://gw.test' },
		});
		await expect(hooks.delete.call(ctx as never)).rejects.toThrow(
			'The Base URL of the Zynia API credential must use HTTPS',
		);
		expect(ctx.calls).toHaveLength(0);
		expect(ctx.staticData).toEqual({ webhookId: 'wh_1', webhookSecret: 's' });
	});
});

describe('webhook', () => {
	const SECRET = 'whsec_abc';
	const body = { object: 'whatsapp_business_account', entry: [{ id: '1', changes: [] }] };
	// What Meta/the gateway really sent: other key order and whitespace than JSON.stringify(body).
	const raw =
		'{ "entry": [ {"changes": [], "id": "1"} ],\n  "object": "whatsapp_business_account" }';

	const delivery = (
		signature: string | undefined,
		secret = SECRET,
		extra: {
			mode?: 'manual' | 'trigger';
			rawBody?: Buffer | undefined;
			staticData?: Record<string, unknown>;
		} = {},
	) => {
		const response = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
		const headers: Record<string, string> = {
			'x-zynia-event-id': 'evt_1',
			'x-zynia-event-field': 'messages',
			'x-zynia-delivery-id': 'dlv_1',
			'x-zynia-attempt': '1',
		};
		if (signature) headers['x-zynia-signature'] = signature;
		const rawBody = 'rawBody' in extra ? extra.rawBody : Buffer.from(raw);
		const ctx = {
			...fakeContext({
				mode: extra.mode,
				staticData:
					extra.staticData ?? (secret ? { webhookId: 'wh_1', webhookSecret: secret } : {}),
			}),
			getRequestObject: () => ({ rawBody, readRawBody: vi.fn() }),
			getResponseObject: () => response,
			getHeaderData: () => headers,
			getBodyData: () => body,
		};
		return { ctx, response };
	};
	const now = () => Math.floor(Date.now() / 1000);
	const sign = (t: number, secret = SECRET, payload = raw) =>
		`t=${t},v1=${createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')}`;

	it('emits the body as it came, plus _zynia, checking the signature over the raw bytes', async () => {
		expect(raw).not.toBe(JSON.stringify(body));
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

	it('refuses a signature computed over the re-serialised body', async () => {
		const { ctx, response } = delivery(sign(now(), SECRET, JSON.stringify(body)));
		expect(await trigger.webhook.call(ctx as never)).toEqual({ noWebhookResponse: true });
		expect(response.status).toHaveBeenCalledWith(401);
	});

	it('answers 401, not 500, when the request has no raw body', async () => {
		const { ctx, response } = delivery(sign(now()), SECRET, { rawBody: undefined });
		expect(await trigger.webhook.call(ctx as never)).toEqual({ noWebhookResponse: true });
		expect(response.status).toHaveBeenCalledWith(401);
	});

	it('in test mode verifies with the test secret, not the production one', async () => {
		const staticData = {
			webhookId: 'wh_prod',
			webhookSecret: 'prod_secret',
			testWebhookId: 'wh_test',
			testWebhookSecret: SECRET,
		};
		const ok = delivery(sign(now()), SECRET, { mode: 'manual', staticData });
		expect((await trigger.webhook.call(ok.ctx as never)).workflowData).toBeDefined();

		const wrong = delivery(sign(now(), 'prod_secret'), SECRET, { mode: 'manual', staticData });
		expect(await trigger.webhook.call(wrong.ctx as never)).toEqual({ noWebhookResponse: true });
		expect(wrong.response.status).toHaveBeenCalledWith(401);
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
