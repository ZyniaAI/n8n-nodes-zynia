import { NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { Zynia } from '../nodes/Zynia/Zynia.node';
import { fakeContext, rl } from './helpers/context';

const node = new Zynia();
const tpl = (name: string) => ({ name, language: 'pt_BR', status: 'APPROVED' });

describe('Phone Number › Get Many', () => {
	it('returns one item per number', async () => {
		const ctx = fakeContext({
			params: { resource: 'phoneNumber', operation: 'getAll' },
			answers: [
				{
					statusCode: 200,
					body: { data: [{ phone_number_id: '1001' }, { phone_number_id: '1002' }] },
				},
			],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out).toEqual([
			{ json: { phone_number_id: '1001' }, pairedItem: { item: 0 } },
			{ json: { phone_number_id: '1002' }, pairedItem: { item: 0 } },
		]);
	});
});

describe('Template › Get Many', () => {
	it('stops at the limit', async () => {
		const ctx = fakeContext({
			params: {
				resource: 'template',
				operation: 'getAll',
				wabaId: rl('2001'),
				returnAll: false,
				limit: 2,
				filters: { name: 'promo' },
			},
			answers: [
				{
					statusCode: 200,
					body: {
						data: [tpl('a'), tpl('b'), tpl('c')],
						paging: { cursors: { after: 'x' }, next: 'n' },
					},
				},
			],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out!.map((i) => i.json.name)).toEqual(['a', 'b']);
		expect(ctx.calls[0]).toMatchObject({
			url: '/v1/wabas/2001/message_templates',
			qs: { status: 'APPROVED', name: 'promo', limit: 2 },
		});
	});

	it('follows pages with Return All', async () => {
		const ctx = fakeContext({
			params: {
				resource: 'template',
				operation: 'getAll',
				wabaId: rl('2001'),
				returnAll: true,
				filters: { status: 'ALL' },
			},
			answers: [
				{
					statusCode: 200,
					body: { data: [tpl('a')], paging: { cursors: { after: 'x' }, next: 'n' } },
				},
				{ statusCode: 200, body: { data: [tpl('b')], paging: { cursors: { after: 'y' } } } },
			],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out!.map((i) => i.json.name)).toEqual(['a', 'b']);
		expect(ctx.calls[0]!.qs).toEqual({ limit: 100 });
		expect(ctx.calls[1]!.qs).toEqual({ limit: 100, after: 'x' });
	});

	it('stops when the gateway repeats the cursor', async () => {
		const page = (name: string) => ({
			statusCode: 200,
			body: { data: [tpl(name)], paging: { cursors: { after: 'x' }, next: 'n' } },
		});
		const ctx = fakeContext({
			params: {
				resource: 'template',
				operation: 'getAll',
				wabaId: rl('2001'),
				returnAll: true,
				filters: { status: 'ALL' },
			},
			answers: [page('a'), page('b'), page('c')],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out!.map((i) => i.json.name)).toEqual(['a', 'b']);
		expect(ctx.calls).toHaveLength(2);
	});

	it('refuses an account ID that is not digits only, without a request', async () => {
		for (const value of ['../phone-numbers', 'abc', '']) {
			const ctx = fakeContext({
				params: { resource: 'template', operation: 'getAll', wabaId: rl(value, 'id') },
			});
			const error = await node.execute.call(ctx as never).catch((e) => e);
			expect(error, value).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe('WhatsApp Business Account must be an ID with digits only');
			expect(ctx.calls).toHaveLength(0);
		}
	});

	it('accepts an account ID that an expression gave as a number or with outer spaces', async () => {
		for (const value of [2001, ' 2001 ']) {
			const ctx = fakeContext({
				params: {
					resource: 'template',
					operation: 'getAll',
					wabaId: { __rl: true, mode: 'id', value },
				},
				answers: [{ statusCode: 200, body: { data: [tpl('a')] } }],
			});
			await node.execute.call(ctx as never);
			expect(ctx.calls[0]!.url).toBe('/v1/wabas/2001/message_templates');
		}
	});
});
