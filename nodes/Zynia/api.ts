import type { IDataObject, IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';
import type { TemplateDefinition } from './lib/template-message';
import { zyniaRequest, type ZyniaResponse } from './transport';

type Context = IExecuteFunctions | ILoadOptionsFunctions;

export interface PhoneNumber extends IDataObject {
	phone_number_id: string;
	waba_id: string;
	display_phone_number: string | null;
	verified_name: string | null;
}

/** The whole template, as needed to build a message or the variable fields. */
export const TEMPLATE_FIELDS = 'name,language,status,category,parameter_format,components';
/** What the template dropdown shows; no components, which makes the list heavy. */
export const TEMPLATE_LIST_FIELDS = 'name,language,category,status';

export async function listPhoneNumbers(this: Context, itemIndex?: number): Promise<PhoneNumber[]> {
	const res = (await zyniaRequest.call(this, 'GET', '/phone-numbers', {
		itemIndex,
	})) as ZyniaResponse<{
		data: PhoneNumber[];
	}>;
	return res.body.data ?? [];
}

export async function wabaOfNumber(
	this: Context,
	phoneNumberId: string,
	itemIndex?: number,
): Promise<string> {
	const phone = (await listPhoneNumbers.call(this, itemIndex)).find(
		(p) => p.phone_number_id === phoneNumberId,
	);
	if (!phone) throw new Error(`Phone number ${phoneNumberId} is not one of this API key's numbers`);
	return phone.waba_id;
}

/**
 * GET /v1/wabas/{wabaId}/message_templates (Meta's list, passed through), following
 * `paging.cursors.after` while Meta says there is a next page, up to `max` templates.
 */
export async function listTemplates(
	this: Context,
	wabaId: string,
	qs: IDataObject,
	max = Infinity,
	itemIndex?: number,
): Promise<IDataObject[]> {
	const out: IDataObject[] = [];
	let after: string | undefined;
	do {
		const limit = Number.isFinite(max) ? Math.min(100, max - out.length) : 100;
		const res = (await zyniaRequest.call(
			this,
			'GET',
			`/wabas/${encodeURIComponent(wabaId)}/message_templates`,
			{
				qs: { ...qs, limit, ...(after ? { after } : {}) },
				itemIndex,
			},
		)) as ZyniaResponse<{
			data?: IDataObject[];
			paging?: { next?: string; cursors?: { after?: string } };
		}>;
		out.push(...(res.body.data ?? []));
		after = res.body.paging?.next ? res.body.paging.cursors?.after : undefined;
	} while (after && out.length < max);
	return Number.isFinite(max) ? out.slice(0, max) : out;
}

/** `name|language`, as the template dropdown stores it. */
export function parseTemplateValue(value: string): { name: string; language: string } {
	const at = value.lastIndexOf('|');
	return at > 0
		? { name: value.slice(0, at), language: value.slice(at + 1) }
		: { name: value, language: '' };
}

export async function findTemplate(
	this: Context,
	wabaId: string,
	name: string,
	language: string,
	itemIndex?: number,
): Promise<TemplateDefinition | undefined> {
	const list = await listTemplates.call(
		this,
		wabaId,
		{ name, fields: TEMPLATE_FIELDS },
		Infinity,
		itemIndex,
	);
	const hit = list.find((t) => t.name === name && t.language === language);
	return hit ? (hit as unknown as TemplateDefinition) : undefined;
}
