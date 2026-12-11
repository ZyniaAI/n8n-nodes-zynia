import { describe, expect, it } from 'vitest';
import type { INodeProperties } from 'n8n-workflow';
import { properties } from '../nodes/Zynia/description';

const all = (list: INodeProperties[]): INodeProperties[] =>
	list.flatMap((p) => [
		p,
		...all((p.options ?? []).filter((o): o is INodeProperties => 'type' in o)),
	]);

describe('description', () => {
	it('refreshes the variables when the number (and so the WABA) or the template changes', () => {
		const variables = properties.find((p) => p.name === 'variables');
		expect(variables?.typeOptions?.loadOptionsDependsOn).toEqual([
			'phoneNumberId.value',
			'template',
		]);
	});

	it('says the Idempotency Key must be unique per item', () => {
		const keys = all(properties).filter((p) => p.name === 'idempotencyKey');
		expect(keys.length).toBeGreaterThan(0);
		for (const key of keys) {
			expect(key.description).toMatch(/unique per item/i);
			expect(key.description).toMatch(/expression/i);
		}
	});

	it('checks an ID typed by hand in both resource locators', () => {
		for (const name of ['phoneNumberId', 'wabaId']) {
			const locators = properties.filter((p) => p.name === name);
			expect(locators.length, name).toBeGreaterThan(0);
			for (const locator of locators) {
				const byId = locator.modes?.find((m) => m.name === 'id');
				expect(byId?.validation, name).toEqual([
					{
						type: 'regex',
						properties: { regex: '^\\d+$', errorMessage: expect.stringMatching(/digits only/) },
					},
				]);
			}
		}
	});
});
