import { beforeEach, describe, expect, it } from 'vitest';
import { clearTemplateCache } from '../nodes/Zynia/api';
import { Zynia } from '../nodes/Zynia/Zynia.node';
import { fakeContext, rl } from './helpers/context';

const node = new Zynia();
beforeEach(() => clearTemplateCache());
const PHONES = {
	data: [
		{
			phone_number_id: '1001',
			waba_id: '2001',
			display_phone_number: '+55 41 9999-0000',
			verified_name: 'Loja',
		},
		{ phone_number_id: '1002', waba_id: '2002', display_phone_number: null, verified_name: null },
	],
};
const APPROVED = { name: 'promo', language: 'pt_BR', status: 'APPROVED', category: 'MARKETING' };

describe('listSearch', () => {
	it('lists numbers and filters by the typed text', async () => {
		const ctx = fakeContext({ answers: [{ statusCode: 200, body: PHONES }] });
		const all = await node.methods.listSearch.searchPhoneNumbers.call(ctx as never);
		expect(all.results).toEqual([
			{ name: '+55 41 9999-0000 (Loja)', value: '1001' },
			{ name: '1002', value: '1002' },
		]);
		const ctx2 = fakeContext({ answers: [{ statusCode: 200, body: PHONES }] });
		expect(
			(await node.methods.listSearch.searchPhoneNumbers.call(ctx2 as never, 'loja')).results,
		).toHaveLength(1);
	});

	it('lists WABAs', async () => {
		const ctx = fakeContext({
			answers: [{ statusCode: 200, body: { data: [{ waba_id: '2001', status: 'active' }] } }],
		});
		expect((await node.methods.listSearch.searchWabas.call(ctx as never)).results).toEqual([
			{ name: '2001', value: '2001' },
		]);
	});
});

describe('loadOptions.getTemplates', () => {
	it('lists the approved templates of the number’s WABA, across pages', async () => {
		const ctx = fakeContext({
			params: { phoneNumberId: rl('1001') },
			answers: [
				{ statusCode: 200, body: PHONES },
				{
					statusCode: 200,
					body: { data: [APPROVED], paging: { cursors: { after: 'c1' }, next: 'https://x' } },
				},
				{
					statusCode: 200,
					body: { data: [{ ...APPROVED, language: 'en_US', category: 'UTILITY' }], paging: {} },
				},
			],
		});
		expect(await node.methods.loadOptions.getTemplates.call(ctx as never)).toEqual([
			{ name: 'promo (pt_BR, MARKETING)', value: 'promo|pt_BR' },
			{ name: 'promo (en_US, UTILITY)', value: 'promo|en_US' },
		]);
		expect(ctx.calls[1]).toMatchObject({
			url: '/v1/wabas/2001/message_templates',
			qs: { status: 'APPROVED', limit: 100, fields: 'name,language,category,status' },
		});
		expect(ctx.calls[2]).toMatchObject({ qs: { after: 'c1' } });
		expect(String((ctx.calls[1]!.qs as { fields: string }).fields)).not.toContain('components');
	});

	it('is empty without a number', async () => {
		expect(await node.methods.loadOptions.getTemplates.call(fakeContext() as never)).toEqual([]);
	});
});

describe('resourceMapping.getTemplateVariables', () => {
	const answers = (components: unknown[]) => [
		{ statusCode: 200, body: PHONES },
		{
			statusCode: 200,
			body: { data: [{ ...APPROVED, parameter_format: 'POSITIONAL', components }] },
		},
	];

	it('gives one required field per variable', async () => {
		const ctx = fakeContext({
			params: { phoneNumberId: rl('1001'), template: 'promo|pt_BR' },
			answers: answers([{ type: 'BODY', text: 'Hi {{1}}', example: { body_text: [['Ana']] } }]),
		});
		const out = await node.methods.resourceMapping.getTemplateVariables.call(ctx as never);
		expect(out.fields).toEqual([
			{
				id: 'body.1',
				displayName: 'Body {{1}} (e.g. Ana)',
				required: true,
				display: true,
				type: 'string',
				defaultMatch: false,
				canBeUsedToMatch: false,
			},
		]);
		expect(ctx.calls[1]).toMatchObject({ qs: { name: 'promo' } });
	});

	it('explains an unsupported template instead of listing fields', async () => {
		const ctx = fakeContext({
			params: { phoneNumberId: rl('1001'), template: 'promo|pt_BR' },
			answers: answers([{ type: 'HEADER', format: 'LOCATION' }]),
		});
		const out = await node.methods.resourceMapping.getTemplateVariables.call(ctx as never);
		expect(out.fields).toEqual([]);
		expect(out.emptyFieldsNotice).toMatch(/location header.*Components \(JSON\)/);
	});

	it('says when the template has no variables', async () => {
		const ctx = fakeContext({
			params: { phoneNumberId: rl('1001'), template: 'promo|pt_BR' },
			answers: answers([{ type: 'BODY', text: 'Hello' }]),
		});
		expect(
			(await node.methods.resourceMapping.getTemplateVariables.call(ctx as never))
				.emptyFieldsNotice,
		).toMatch(/no variables/);
	});
});
