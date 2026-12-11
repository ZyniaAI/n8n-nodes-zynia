import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { clearTemplateCache, TEMPLATE_CACHE_TTL_MS } from '../nodes/Zynia/api';
import { Zynia } from '../nodes/Zynia/Zynia.node';
import { fakeContext, rl } from './helpers/context';

const node = new Zynia();
beforeEach(() => clearTemplateCache());
const SENT = {
	messaging_product: 'whatsapp',
	contacts: [{ wa_id: '5511999990000' }],
	messages: [{ id: 'wamid.X' }],
};
const PHONES = { data: [{ phone_number_id: '1001', waba_id: '2001' }] };
const TEMPLATE = (components: unknown[], parameter_format = 'POSITIONAL') => ({
	data: [
		{
			name: 'promo',
			language: 'pt_BR',
			status: 'APPROVED',
			category: 'MARKETING',
			parameter_format,
			components,
		},
	],
});

describe('Message › Send Text', () => {
	it('posts a text message with preview and idempotency key', async () => {
		const ctx = fakeContext({
			params: {
				resource: 'message',
				operation: 'sendText',
				phoneNumberId: rl('1001'),
				to: '+55 11 99999-0000',
				text: 'Olá',
				textOptions: { previewUrl: true, idempotencyKey: 'order-1' },
			},
			answers: [{ statusCode: 200, body: SENT, headers: { 'idempotent-replayed': 'true' } }],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(ctx.calls[0]).toMatchObject({
			method: 'POST',
			url: '/v1/phone-numbers/1001/messages',
			headers: { 'Idempotency-Key': 'order-1' },
			body: {
				messaging_product: 'whatsapp',
				to: '5511999990000',
				type: 'text',
				text: { body: 'Olá', preview_url: true },
			},
		});
		expect(out).toEqual([
			{ json: { ...SENT, _zynia: { idempotent_replayed: true } }, pairedItem: { item: 0 } },
		]);
	});

	it('sends no Idempotency-Key header when the option is empty', async () => {
		const ctx = fakeContext({
			params: {
				resource: 'message',
				operation: 'sendText',
				phoneNumberId: rl('1001'),
				to: '5511',
				text: 'x',
			},
			answers: [{ statusCode: 200, body: SENT }],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(ctx.calls[0]!.headers).toEqual({});
		expect(out![0]!.json).toEqual(SENT);
	});

	it('keeps going on failure when Continue On Fail is on', async () => {
		const ctx = fakeContext({
			params: {
				resource: 'message',
				operation: 'sendText',
				phoneNumberId: rl('1001'),
				to: '5511',
				text: 'x',
			},
			continueOnFail: true,
			answers: [
				{
					statusCode: 409,
					body: { error: { type: 'GatewayError', code: 'phone_number_not_ready', message: 'm' } },
				},
			],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out).toEqual([
			{
				json: {
					error: 'The phone number is not ready to send yet',
					description: 'Finish connecting it in Zynia.',
					httpCode: '409',
				},
				pairedItem: { item: 0 },
			},
		]);
	});

	it('refuses a `to` without digits and sends nothing', async () => {
		const ctx = fakeContext({
			params: {
				resource: 'message',
				operation: 'sendText',
				phoneNumberId: rl('1001'),
				to: 'abc',
				text: 'x',
			},
		});
		const error = await node.execute.call(ctx as never).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect((error as NodeOperationError).message).toMatch(/phone number/i);
		expect((error as NodeOperationError).context.itemIndex).toBe(0);
		expect(ctx.calls).toHaveLength(0);
	});

	it('refuses a phone number ID that is not digits only and sends nothing', async () => {
		for (const operation of ['sendText', 'sendTemplate']) {
			const ctx = fakeContext({
				params: {
					resource: 'message',
					operation,
					phoneNumberId: rl('../wabas', 'id'),
					to: '5511',
					text: 'x',
					template: 'promo|pt_BR',
				},
			});
			const error = await node.execute.call(ctx as never).catch((e: unknown) => e);
			expect(error, operation).toBeInstanceOf(NodeOperationError);
			expect((error as NodeOperationError).message).toBe(
				'Phone Number must be an ID with digits only',
			);
			expect((error as NodeOperationError).context.itemIndex).toBe(0);
			expect(ctx.calls).toHaveLength(0);
		}
	});

	it('accepts a numeric `to`', async () => {
		const ctx = fakeContext({
			params: {
				resource: 'message',
				operation: 'sendText',
				phoneNumberId: rl('1001'),
				to: 5511999990000,
				text: 'x',
			},
			answers: [{ statusCode: 200, body: SENT }],
		});
		await node.execute.call(ctx as never);
		expect((ctx.calls[0]!.body as { to: string }).to).toBe('5511999990000');
	});
});

describe('Message › Send Template', () => {
	const params = (extra: Record<string, unknown> = {}) => ({
		resource: 'message',
		operation: 'sendTemplate',
		phoneNumberId: rl('1001'),
		to: '5511999990000',
		template: 'promo|pt_BR',
		variables: {
			mappingMode: 'defineBelow',
			value: { 'body.1': 'Ana', 'header.media': 'https://cdn.test/a.jpg' },
		},
		...extra,
	});

	it('builds the components from the variables', async () => {
		const ctx = fakeContext({
			params: params(),
			answers: [
				{ statusCode: 200, body: PHONES },
				{
					statusCode: 200,
					body: TEMPLATE([
						{ type: 'HEADER', format: 'IMAGE' },
						{ type: 'BODY', text: 'Oi {{1}}' },
					]),
				},
				{
					statusCode: 200,
					body: SENT,
					headers: { 'zynia-readiness-missing': 'business_verification' },
				},
			],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(ctx.calls[2]).toMatchObject({
			method: 'POST',
			url: '/v1/phone-numbers/1001/messages',
			body: {
				messaging_product: 'whatsapp',
				recipient_type: 'individual',
				to: '5511999990000',
				type: 'template',
				template: {
					name: 'promo',
					language: { code: 'pt_BR' },
					components: [
						{
							type: 'header',
							parameters: [{ type: 'image', image: { link: 'https://cdn.test/a.jpg' } }],
						},
						{ type: 'body', parameters: [{ type: 'text', text: 'Ana' }] },
					],
				},
			},
		});
		expect(out![0]!.json._zynia).toEqual({ readiness_missing: ['business_verification'] });
	});

	it('refuses a missing variable before sending', async () => {
		const ctx = fakeContext({
			params: params({ variables: { mappingMode: 'defineBelow', value: { 'body.1': '' } } }),
			answers: [
				{ statusCode: 200, body: PHONES },
				{ statusCode: 200, body: TEMPLATE([{ type: 'BODY', text: 'Oi {{1}}' }]) },
			],
		});
		await expect(node.execute.call(ctx as never)).rejects.toThrow(
			/Missing template variables: body.1/,
		);
		expect(ctx.calls).toHaveLength(2);
	});

	it('refuses an unsupported template unless Components (JSON) is given', async () => {
		const answers = () => [
			{ statusCode: 200, body: PHONES },
			{
				statusCode: 200,
				body: TEMPLATE([
					{ type: 'HEADER', format: 'LOCATION' },
					{ type: 'BODY', text: 'Aqui' },
				]),
			},
		];
		const refused = fakeContext({ params: params(), answers: answers() });
		await expect(node.execute.call(refused as never)).rejects.toThrow(/location header/);

		const own = [
			{
				type: 'header',
				parameters: [{ type: 'location', location: { latitude: 1, longitude: 2 } }],
			},
		];
		const ctx = fakeContext({
			params: params({ templateOptions: { componentsJson: JSON.stringify(own) } }),
			answers: [{ statusCode: 200, body: SENT }],
		});
		await node.execute.call(ctx as never);
		expect(
			(ctx.calls[0]!.body as { template: { components: unknown } }).template.components,
		).toEqual(own);
	});

	it('skips the number and template lookups when Components (JSON) is set', async () => {
		const own = [{ type: 'body', parameters: [{ type: 'text', text: 'Ana' }] }];
		const ctx = fakeContext({
			params: params({ templateOptions: { componentsJson: JSON.stringify(own) } }),
			answers: [{ statusCode: 200, body: SENT }],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out![0]!.json).toEqual(SENT);
		expect(ctx.calls.map((c) => `${String(c.method)} ${String(c.url)}`)).toEqual([
			'POST /v1/phone-numbers/1001/messages',
		]);
		expect(ctx.calls[0]!.body).toEqual({
			messaging_product: 'whatsapp',
			recipient_type: 'individual',
			to: '5511999990000',
			type: 'template',
			template: { name: 'promo', language: { code: 'pt_BR' }, components: own },
		});
	});

	it('refuses Components (JSON) that is not an array', async () => {
		const ctx = fakeContext({
			params: params({ templateOptions: { componentsJson: '{"type":"body"}' } }),
		});
		await expect(node.execute.call(ctx as never)).rejects.toThrow(/must be a JSON array/);
		expect(ctx.calls).toHaveLength(0);
	});

	it.each([
		['an array from an expression', [{ type: 'body', parameters: [] }]],
		['an empty string', ''],
		['"[]"', '[]'],
		['an empty array', []],
	])('takes Components (JSON) as %s without crashing', async (_label, componentsJson) => {
		const ctx = fakeContext({
			params: params({ templateOptions: { componentsJson } }),
			answers: [
				{ statusCode: 200, body: PHONES },
				{
					statusCode: 200,
					body: TEMPLATE([
						{ type: 'HEADER', format: 'IMAGE' },
						{ type: 'BODY', text: 'Oi {{1}}' },
					]),
				},
				{ statusCode: 200, body: SENT },
			],
		});
		await node.execute.call(ctx as never);
		const post = ctx.calls.at(-1)!;
		const sent = (post.body as { template: { components: Array<{ type: string }> } }).template
			.components;
		if (Array.isArray(componentsJson) && componentsJson.length) {
			expect(sent).toEqual(componentsJson);
			expect(ctx.calls).toHaveLength(1);
		} else {
			expect(sent.map((c) => c.type)).toEqual(['header', 'body']);
			expect(ctx.calls).toHaveLength(3);
		}
	});

	it('refuses Components (JSON) that is an object value, with the item index', async () => {
		const ctx = fakeContext({
			params: params({ templateOptions: { componentsJson: { type: 'body' } } }),
		});
		const error = await node.execute.call(ctx as never).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect((error as NodeOperationError).message).toMatch(/must be a JSON array/);
		expect((error as NodeOperationError).context.itemIndex).toBe(0);
	});

	it('works with a numeric `to` and refuses one without digits before any request', async () => {
		const ok = fakeContext({
			params: params({ to: 5511999990000 }),
			answers: [
				{ statusCode: 200, body: PHONES },
				{ statusCode: 200, body: TEMPLATE([{ type: 'BODY', text: 'Oi {{1}}' }]) },
				{ statusCode: 200, body: SENT },
			],
		});
		await node.execute.call(ok as never);
		expect((ok.calls[2]!.body as { to: string }).to).toBe('5511999990000');

		const bad = fakeContext({ params: params({ to: 'abc' }) });
		const error = await node.execute.call(bad as never).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect((error as NodeOperationError).context.itemIndex).toBe(0);
		expect(bad.calls).toHaveLength(0);
	});

	it('looks the number and the template up once per execute, however many items', async () => {
		const ctx = fakeContext({
			params: params(),
			items: 2,
			answers: [
				{ statusCode: 200, body: PHONES },
				{ statusCode: 200, body: TEMPLATE([{ type: 'BODY', text: 'Oi {{1}}' }]) },
				{ statusCode: 200, body: SENT },
				{ statusCode: 200, body: SENT },
			],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out).toHaveLength(2);
		expect(ctx.calls.map((c) => `${String(c.method)} ${String(c.url)}`)).toEqual([
			'GET /v1/phone-numbers',
			'GET /v1/wabas/2001/message_templates',
			'POST /v1/phone-numbers/1001/messages',
			'POST /v1/phone-numbers/1001/messages',
		]);
	});

	describe('template cache across executions', () => {
		const BODY = TEMPLATE([{ type: 'BODY', text: 'Oi {{1}}' }]);
		const gets = (ctx: { calls: Array<Record<string, unknown>> }) =>
			ctx.calls.filter((c) => String(c.url).endsWith('/message_templates')).length;
		const run = (
			answers: Array<{ statusCode: number; body: unknown }>,
			credentials?: Record<string, unknown>,
			credentialId?: string | null,
		) => {
			const ctx = fakeContext({ params: params(), answers, credentials, credentialId });
			return node.execute.call(ctx as never).then(() => ctx);
		};
		const first = () => [
			{ statusCode: 200, body: PHONES },
			{ statusCode: 200, body: BODY },
			{ statusCode: 200, body: SENT },
		];
		const cached = () => [
			{ statusCode: 200, body: PHONES },
			{ statusCode: 200, body: SENT },
		];

		afterEach(() => vi.useRealTimers());

		it('asks Meta once for two executions with the same credentials', async () => {
			expect(gets(await run(first()))).toBe(1);
			expect(gets(await run(cached()))).toBe(0);
		});

		it('keeps the cache apart per n8n credential', async () => {
			expect(gets(await run(first()))).toBe(1);
			const other = { apiKey: 'zgw_other', baseUrl: 'https://gw.test/' };
			expect(gets(await run(first(), other, 'cred-2'))).toBe(1);
			expect(gets(await run(cached()))).toBe(0);
		});

		it('does not cache without a saved credential', async () => {
			expect(gets(await run(first(), undefined, null))).toBe(1);
			expect(gets(await run(first(), undefined, null))).toBe(1);
		});

		it('keeps the cache apart per gateway', async () => {
			expect(gets(await run(first()))).toBe(1);
			const other = { apiKey: 'zgw_test', baseUrl: 'https://other.test/' };
			expect(gets(await run(first(), other))).toBe(1);
		});

		it('asks again after the TTL', async () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date('2026-12-09T10:00:00Z'));
			expect(gets(await run(first()))).toBe(1);
			vi.setSystemTime(Date.now() + TEMPLATE_CACHE_TTL_MS - 1);
			expect(gets(await run(cached()))).toBe(0);
			vi.setSystemTime(Date.now() + 2);
			expect(gets(await run(first()))).toBe(1);
		});

		it('does not cache a template that was not found', async () => {
			const missing = fakeContext({
				params: params(),
				answers: [
					{ statusCode: 200, body: PHONES },
					{ statusCode: 200, body: { data: [] } },
				],
			});
			await expect(node.execute.call(missing as never)).rejects.toThrow(/was not found/);
			expect(gets(await run(first()))).toBe(1);
		});

		it('does not cache a failed lookup', async () => {
			const failed = fakeContext({
				params: params(),
				answers: [
					{ statusCode: 200, body: PHONES },
					{ statusCode: 429, body: { error: { code: 'meta_rate_limited' } } },
				],
			});
			await expect(node.execute.call(failed as never)).rejects.toThrow();
			expect(gets(await run(first()))).toBe(1);
		});
	});

	it('does not remember a failed lookup', async () => {
		const ctx = fakeContext({
			params: params(),
			items: 2,
			continueOnFail: true,
			answers: [
				{ statusCode: 500, body: { error: 'internal_error' } },
				{ statusCode: 200, body: PHONES },
				{ statusCode: 200, body: TEMPLATE([{ type: 'BODY', text: 'Oi {{1}}' }]) },
				{ statusCode: 200, body: SENT },
			],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out![0]!.json.error).toBeDefined();
		expect(out![1]!.json).toEqual(SENT);
	});

	it('says when the template is not found', async () => {
		const ctx = fakeContext({
			params: params(),
			answers: [
				{ statusCode: 200, body: PHONES },
				{ statusCode: 200, body: { data: [] } },
			],
		});
		await expect(node.execute.call(ctx as never)).rejects.toThrow(
			/Template promo \(pt_BR\) was not found/,
		);
	});
});

describe('Zynia › error handling in execute', () => {
	const textParams = {
		resource: 'message',
		operation: 'sendText',
		phoneNumberId: rl('1001'),
		to: '5511',
		text: 'x',
	};

	it('with Continue On Fail, turns a failing item into an error item and goes on', async () => {
		const ctx = fakeContext({
			params: textParams,
			items: 2,
			continueOnFail: true,
			answers: [
				{
					statusCode: 409,
					body: { error: { type: 'GatewayError', code: 'phone_number_not_ready', message: 'm' } },
				},
				{ statusCode: 200, body: SENT },
			],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out).toEqual([
			{
				json: {
					error: 'The phone number is not ready to send yet',
					description: 'Finish connecting it in Zynia.',
					httpCode: '409',
				},
				pairedItem: { item: 0 },
			},
			{ json: SENT, pairedItem: { item: 1 } },
		]);
	});

	it('with Continue On Fail, reports a non-n8n error by its message', async () => {
		// No queued answer: the fake HTTP helper throws a plain Error.
		const ctx = fakeContext({ params: textParams, continueOnFail: true });
		const [out] = await node.execute.call(ctx as never);
		expect(out).toEqual([
			{
				json: { error: 'unexpected request POST /v1/phone-numbers/1001/messages' },
				pairedItem: { item: 0 },
			},
		]);
	});

	it('passes an n8n error through unchanged', async () => {
		const ctx = fakeContext({
			params: textParams,
			answers: [
				{ statusCode: 401, body: { error: { type: 'AuthError', code: 'bad_key', message: 'm' } } },
			],
		});
		const error = await node.execute.call(ctx as never).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeApiError);
		expect((error as NodeApiError).httpCode).toBe('401');
	});

	it('passes a NodeOperationError through unchanged', async () => {
		const ctx = fakeContext({ params: { ...textParams, operation: 'nope' } });
		const error = await node.execute.call(ctx as never).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect((error as NodeOperationError).message).toBe('Unsupported operation: message nope');
	});

	it('wraps a non-n8n error in a NodeOperationError with the item index', async () => {
		const ctx = fakeContext({ params: textParams, items: 1 });
		const error = await node.execute.call(ctx as never).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect((error as NodeOperationError).message).toBe(
			'unexpected request POST /v1/phone-numbers/1001/messages',
		);
		expect((error as NodeOperationError).context.itemIndex).toBe(0);
	});
});
