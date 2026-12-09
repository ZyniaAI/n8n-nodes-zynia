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
		const next = res.body.paging?.next ? res.body.paging.cursors?.after : undefined;
		// A cursor that does not move would make this loop forever.
		if (next === after) break;
		after = next;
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

/** How long a found template definition is reused across executions. */
export const TEMPLATE_CACHE_TTL_MS = 5 * 60_000;
const TEMPLATE_CACHE_MAX = 500;
const templateCache = new Map<string, { at: number; template: TemplateDefinition }>();

export function clearTemplateCache(): void {
	templateCache.clear();
}

/**
 * The cache key. It starts with the id of the node's n8n credential and the gateway, so another
 * credential cannot read a cached template by naming the same WABA; no key material is kept.
 * Without a saved credential there is no key, and nothing is cached.
 */
async function templateCacheKey(
	this: Context,
	wabaId: string,
	name: string,
	language: string,
): Promise<string | undefined> {
	const credentialId = this.getNode().credentials?.zyniaApi?.id;
	if (!credentialId) return undefined;
	const { baseUrl } = await this.getCredentials('zyniaApi');
	return JSON.stringify([credentialId, String(baseUrl ?? ''), wabaId, name, language]);
}

/**
 * The template with its components. A hit is reused for TEMPLATE_CACHE_TTL_MS across
 * executions (a workflow with one item per run would otherwise cost one call to Meta's
 * rate-limited management API per send); a template that is not found or a failure is not cached.
 */
export async function findTemplate(
	this: Context,
	wabaId: string,
	name: string,
	language: string,
	itemIndex?: number,
): Promise<TemplateDefinition | undefined> {
	const key = await templateCacheKey.call(this, wabaId, name, language);
	const cached = key === undefined ? undefined : templateCache.get(key);
	if (cached && Date.now() - cached.at < TEMPLATE_CACHE_TTL_MS) return cached.template;

	const list = await listTemplates.call(
		this,
		wabaId,
		{ name, fields: TEMPLATE_FIELDS },
		Infinity,
		itemIndex,
	);
	const hit = list.find((t) => t.name === name && t.language === language);
	if (!hit) return undefined;
	const template = hit as unknown as TemplateDefinition;
	if (key === undefined) return template;
	if (templateCache.size >= TEMPLATE_CACHE_MAX) templateCache.clear();
	templateCache.set(key, { at: Date.now(), template });
	return template;
}
