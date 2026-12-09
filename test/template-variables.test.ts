/** Cases ported from the gateway (test/templates/domain/variables.test.ts, 2b8cf2bf). */
import { describe, expect, it } from 'vitest';
import {
	extractVariables,
	fieldKey,
	fieldLabel,
	placeholders,
	unsupportedReason,
} from '../nodes/Zynia/lib/template-variables';

describe('placeholders', () => {
	it('finds positional and named ones, once each, in order', () => {
		expect(placeholders('Hi {{1}}, order {{2}} for {{1}}')).toEqual(['1', '2']);
		expect(placeholders('Thank you, {{first_name}}! Order {{ order_number }}.')).toEqual([
			'first_name',
			'order_number',
		]);
		expect(placeholders('no variables, {{}} or {{Bad-Name}}')).toEqual([]);
	});
});

describe('extractVariables', () => {
	it('reads a positional body with its examples', () => {
		expect(
			extractVariables([
				{
					type: 'BODY',
					text: 'Thank you, {{1}}! Your order number is {{2}}.',
					example: { body_text: [['Pablo', '860198-230332']] },
				},
			]),
		).toEqual([
			{ component: 'body', kind: 'text', key: '1', example: 'Pablo' },
			{ component: 'body', kind: 'text', key: '2', example: '860198-230332' },
		]);
	});

	it('reads named parameters in header and body', () => {
		expect(
			extractVariables([
				{
					type: 'HEADER',
					format: 'TEXT',
					text: 'Our new sale starts {{sale_start_date}}!',
					example: {
						header_text_named_params: [{ param_name: 'sale_start_date', example: 'December 1st' }],
					},
				},
				{
					type: 'BODY',
					text: 'Thank you, {{first_name}}! Your order number is {{order_number}}.',
					example: {
						body_text_named_params: [
							{ param_name: 'first_name', example: 'Pablo' },
							{ param_name: 'order_number', example: '860198-230332' },
						],
					},
				},
				{ type: 'FOOTER', text: 'Lucky Shrub' },
			]),
		).toEqual([
			{ component: 'header', kind: 'text', key: 'sale_start_date', example: 'December 1st' },
			{ component: 'body', kind: 'text', key: 'first_name', example: 'Pablo' },
			{ component: 'body', kind: 'text', key: 'order_number', example: '860198-230332' },
		]);
	});

	it('asks for media or a location in those headers', () => {
		expect(
			extractVariables([
				{ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['4::aW...'] } },
				{ type: 'header', format: 'location' },
			]),
		).toEqual([
			{ component: 'header', kind: 'media', format: 'IMAGE' },
			{ component: 'header', kind: 'location' },
		]);
	});

	it('reads URL and copy-code buttons with their index', () => {
		expect(
			extractVariables([
				{
					type: 'BUTTONS',
					buttons: [
						{ type: 'QUICK_REPLY', text: 'Unsubscribe from Promos' },
						{
							type: 'URL',
							text: 'Shop Now',
							url: 'https://www.luckyshrub.com/shop?promo={{1}}',
							example: ['summer2023'],
						},
						{ type: 'URL', text: 'Site', url: 'https://www.luckyshrub.com' },
						{ type: 'COPY_CODE', example: '250FF' },
						{ type: 'PHONE_NUMBER', text: 'Call', phone_number: '15550051310' },
					],
				},
			]),
		).toEqual([
			{ component: 'button', kind: 'url', index: 1, key: '1', example: 'summer2023' },
			{ component: 'button', kind: 'coupon_code', index: 3, example: '250FF' },
		]);
	});

	it('has nothing for a template without variables', () => {
		expect(extractVariables([{ type: 'BODY', text: 'Hello world' }])).toEqual([]);
		expect(extractVariables([])).toEqual([]);
	});
});

describe('unsupportedReason', () => {
	it('accepts header, body, footer and the known buttons', () => {
		expect(
			unsupportedReason([
				{ type: 'HEADER', format: 'VIDEO' },
				{ type: 'BODY', text: 'x' },
				{ type: 'FOOTER', text: 'y' },
				{
					type: 'BUTTONS',
					buttons: [
						{ type: 'QUICK_REPLY' },
						{ type: 'URL' },
						{ type: 'PHONE_NUMBER' },
						{ type: 'COPY_CODE' },
					],
				},
			]),
		).toBeNull();
	});

	it('names what it cannot fill', () => {
		expect(unsupportedReason([{ type: 'HEADER', format: 'LOCATION' }])).toBe('location header');
		expect(unsupportedReason([{ type: 'CAROUSEL', cards: [] }])).toBe('CAROUSEL component');
		expect(unsupportedReason([{ type: 'BUTTONS', buttons: [{ type: 'OTP' }] }])).toBe('OTP button');
	});

	it('refuses the OTP button of an authentication template', () => {
		expect(
			unsupportedReason([
				{ type: 'BODY', add_security_recommendation: true },
				{ type: 'FOOTER', code_expiration_minutes: 10 },
				{
					type: 'BUTTONS',
					buttons: [{ type: 'OTP', otp_type: 'COPY_CODE', text: 'Copiar código' }],
				},
			]),
		).toBe('OTP button');
	});
});

describe('fieldKey and fieldLabel', () => {
	it('use the gateway keys and readable labels', () => {
		const vars = extractVariables([
			{ type: 'HEADER', format: 'DOCUMENT' },
			{ type: 'BODY', text: 'Hi {{1}}', example: { body_text: [['Ana']] } },
			{
				type: 'BUTTONS',
				buttons: [{ type: 'URL', url: 'https://x.test/{{1}}' }, { type: 'COPY_CODE' }],
			},
		]);
		expect(vars.map(fieldKey)).toEqual([
			'header.media',
			'body.1',
			'button.0.1',
			'button.1.coupon_code',
		]);
		expect(vars.map(fieldLabel)).toEqual([
			'Header Document (URL or Media ID)',
			'Body {{1}} (e.g. Ana)',
			'Button 1 URL Suffix {{1}}',
			'Button 2 Coupon Code',
		]);
	});
});
