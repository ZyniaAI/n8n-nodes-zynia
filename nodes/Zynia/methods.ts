import type {
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodePropertyOptions,
	ResourceMapperFields,
} from 'n8n-workflow';
import {
	findTemplate,
	listPhoneNumbers,
	listTemplates,
	parseTemplateValue,
	TEMPLATE_LIST_FIELDS,
	wabaOfNumber,
} from './api';
import {
	extractVariables,
	fieldKey,
	fieldLabel,
	unsupportedReason,
} from './lib/template-variables';
import { zyniaRequest, type ZyniaResponse } from './transport';

const matches = (filter: string | undefined, ...texts: Array<string | null | undefined>) =>
	!filter || texts.some((t) => (t ?? '').toLowerCase().includes(filter.toLowerCase()));

const currentPhone = (ctx: ILoadOptionsFunctions) =>
	String(ctx.getCurrentNodeParameter('phoneNumberId', { extractValue: true }) ?? '');

export const listSearch = {
	async searchPhoneNumbers(
		this: ILoadOptionsFunctions,
		filter?: string,
	): Promise<INodeListSearchResult> {
		const phones = await listPhoneNumbers.call(this);
		return {
			results: phones
				.filter((p) => matches(filter, p.display_phone_number, p.verified_name, p.phone_number_id))
				.map((p) => ({
					name: p.display_phone_number
						? `${p.display_phone_number}${p.verified_name ? ` (${p.verified_name})` : ''}`
						: p.phone_number_id,
					value: p.phone_number_id,
				})),
		};
	},

	async searchWabas(this: ILoadOptionsFunctions, filter?: string): Promise<INodeListSearchResult> {
		const res = (await zyniaRequest.call(this, 'GET', '/wabas')) as ZyniaResponse<{
			data: Array<{ waba_id: string }>;
		}>;
		return {
			results: (res.body.data ?? [])
				.filter((w) => matches(filter, w.waba_id))
				.map((w) => ({ name: w.waba_id, value: w.waba_id })),
		};
	},
};

export const loadOptions = {
	async getTemplates(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		const phone = currentPhone(this);
		if (!phone) return [];
		const waba = await wabaOfNumber.call(this, phone);
		const templates = await listTemplates.call(this, waba, {
			status: 'APPROVED',
			fields: TEMPLATE_LIST_FIELDS,
		});
		return templates.map((t) => ({
			name: `${String(t.name)} (${String(t.language)}, ${String(t.category)})`,
			value: `${String(t.name)}|${String(t.language)}`,
		}));
	},
};

export const resourceMapping = {
	async getTemplateVariables(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
		const phone = currentPhone(this);
		const value = String(this.getCurrentNodeParameter('template') ?? '');
		if (!phone || !value)
			return { fields: [], emptyFieldsNotice: 'Choose a phone number and a template first.' };
		const { name, language } = parseTemplateValue(value);
		const waba = await wabaOfNumber.call(this, phone);
		const template = await findTemplate.call(this, waba, name, language);
		if (!template)
			return { fields: [], emptyFieldsNotice: `Template ${name} (${language}) was not found.` };
		const reason = unsupportedReason(template.components);
		if (reason)
			return {
				fields: [],
				emptyFieldsNotice: `This template is not supported by this node (${reason}). Use the Components (JSON) option.`,
			};
		const variables = extractVariables(template.components);
		if (!variables.length)
			return { fields: [], emptyFieldsNotice: 'This template has no variables.' };
		return {
			fields: variables.map((v) => ({
				id: fieldKey(v),
				displayName: fieldLabel(v),
				required: true,
				display: true,
				type: 'string',
				defaultMatch: false,
				canBeUsedToMatch: false,
			})),
		};
	},
};
