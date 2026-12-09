/** Expected bodies ported from the gateway (test/templates/domain/template-message.test.ts, 2b8cf2bf). */
import { describe, expect, it } from 'vitest';
import {
	buildTemplateComponents,
	buildTemplateMessage,
	missingKeys,
	type TemplateDefinition,
} from '../nodes/Zynia/lib/template-message';

const def = (components: unknown[], parameter_format = 'POSITIONAL'): TemplateDefinition => ({
	name: 'promo_bf',
	language: 'pt_BR',
	parameter_format,
	components,
});

describe('positional template with header, body, footer and buttons', () => {
	const tpl = def([
		{ type: 'HEADER', format: 'TEXT', text: 'Oferta para {{1}}' },
		{ type: 'BODY', text: 'Olá {{1}}! Use {{2}} até {{3}}. Obrigado, {{1}}.' },
		{ type: 'FOOTER', text: 'Loja Zynia' },
		{
			type: 'BUTTONS',
			buttons: [
				{ type: 'URL', text: 'Comprar', url: 'https://loja.test/c/{{1}}' },
				{ type: 'COPY_CODE', example: 'BF10' },
				{ type: 'QUICK_REPLY', text: 'Parar promoções' },
			],
		},
	]);
	const values = {
		'header.1': 'Ana',
		'body.1': 'Ana',
		'body.2': 'BF10',
		'body.3': 'sexta',
		'button.0.1': 'ana silva/ç',
		'button.1.coupon_code': 'BF10',
	};

	it('builds Meta’s template body', () => {
		expect(buildTemplateMessage(tpl, '+5541991219784', values)).toEqual({
			messaging_product: 'whatsapp',
			recipient_type: 'individual',
			to: '+5541991219784',
			type: 'template',
			template: {
				name: 'promo_bf',
				language: { code: 'pt_BR' },
				components: [
					{ type: 'header', parameters: [{ type: 'text', text: 'Ana' }] },
					{
						type: 'body',
						parameters: [
							{ type: 'text', text: 'Ana' },
							{ type: 'text', text: 'BF10' },
							{ type: 'text', text: 'sexta' },
						],
					},
					{
						type: 'button',
						sub_type: 'url',
						index: '0',
						parameters: [{ type: 'text', text: 'ana%20silva%2F%C3%A7' }],
					},
					{
						type: 'button',
						sub_type: 'copy_code',
						index: 1,
						parameters: [{ type: 'coupon_code', coupon_code: 'BF10' }],
					},
				],
			},
		});
	});

	it('keeps positional order by number, whatever the order in the text', () => {
		const components = buildTemplateComponents(
			def([{ type: 'BODY', text: '{{2}} antes de {{1}}' }]),
			{
				'body.1': 'um',
				'body.2': 'dois',
			},
		);
		expect(components[0]!.parameters).toEqual([
			{ type: 'text', text: 'um' },
			{ type: 'text', text: 'dois' },
		]);
	});
});

describe('named template', () => {
	it('sends parameter_name', () => {
		const tpl = def(
			[{ type: 'BODY', text: 'Oi {{first_name}}, pedido {{order_number}} enviado.' }],
			'NAMED',
		);
		expect(
			buildTemplateComponents(tpl, { 'body.first_name': 'Ana', 'body.order_number': '860198' }),
		).toEqual([
			{
				type: 'body',
				parameters: [
					{ type: 'text', parameter_name: 'first_name', text: 'Ana' },
					{ type: 'text', parameter_name: 'order_number', text: '860198' },
				],
			},
		]);
	});
});

describe('media header', () => {
	const tpl = def([
		{ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['4::x'] } },
		{ type: 'BODY', text: 'Novidades!' },
	]);
	it.each([
		['1558081531584829', { id: '1558081531584829' }],
		['https://cdn.test/bf.jpg', { link: 'https://cdn.test/bf.jpg' }],
	])('sends %s as the image', (ref, image) => {
		expect(buildTemplateComponents(tpl, { 'header.media': ref })).toEqual([
			{ type: 'header', parameters: [{ type: 'image', image }] },
		]);
	});
});

describe('overrides and checks', () => {
	it('uses the given components as they are', () => {
		const own = [{ type: 'body', parameters: [{ type: 'text', text: 'x' }] }];
		expect(buildTemplateMessage(def([]), '1', {}, own).template.components).toBe(own);
	});

	it('lists the keys without a value, blank counts as missing', () => {
		const tpl = def([{ type: 'BODY', text: '{{1}} {{2}} {{3}}' }]);
		expect(missingKeys(tpl, { 'body.1': 'a', 'body.2': '  ' })).toEqual(['body.2', 'body.3']);
	});
});
