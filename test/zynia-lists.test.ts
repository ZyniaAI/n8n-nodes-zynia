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
					body: { data: [{ phone_number_id: 'pn1' }, { phone_number_id: 'pn2' }] },
				},
			],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out).toEqual([
			{ json: { phone_number_id: 'pn1' }, pairedItem: { item: 0 } },
			{ json: { phone_number_id: 'pn2' }, pairedItem: { item: 0 } },
		]);
	});
});

describe('Template › Get Many', () => {
	it('stops at the limit', async () => {
		const ctx = fakeContext({
			params: {
				resource: 'template',
				operation: 'getAll',
				wabaId: rl('w1'),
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
			url: '/v1/wabas/w1/message_templates',
			qs: { status: 'APPROVED', name: 'promo', limit: 2 },
		});
	});

	it('follows pages with Return All', async () => {
		const ctx = fakeContext({
			params: {
				resource: 'template',
				operation: 'getAll',
				wabaId: rl('w1'),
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
				wabaId: rl('w1'),
				returnAll: true,
				filters: { status: 'ALL' },
			},
			answers: [page('a'), page('b'), page('c')],
		});
		const [out] = await node.execute.call(ctx as never);
		expect(out!.map((i) => i.json.name)).toEqual(['a', 'b']);
		expect(ctx.calls).toHaveLength(2);
	});
});
