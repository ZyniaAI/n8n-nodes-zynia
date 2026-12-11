import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import {
	findTemplate,
	listPhoneNumbers,
	listTemplates,
	parseTemplateValue,
	wabaOfNumber,
} from './api';
import { properties } from './description';
import { sendMeta } from './lib/headers';
import {
	buildTemplateMessage,
	missingKeys,
	type TemplateDefinition,
	type Values,
} from './lib/template-message';
import { unsupportedReason } from './lib/template-variables';
import { listSearch, loadOptions, resourceMapping } from './methods';
import { zyniaRequest, type ZyniaResponse } from './transport';

/** Lookups shared by the items of one execute() call. A rejected lookup is dropped, not remembered. */
interface Memo {
	wabas: Map<string, Promise<string>>;
	templates: Map<string, Promise<TemplateDefinition | undefined>>;
}

function remember<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
	let hit = cache.get(key);
	if (!hit) {
		hit = load();
		cache.set(key, hit);
		hit.catch(() => cache.delete(key));
	}
	return hit;
}

export class Zynia implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Zynia',
		name: 'zynia',
		icon: { light: 'file:zynia.svg', dark: 'file:zynia.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Send WhatsApp messages and read numbers and templates through Zynia',
		defaults: { name: 'Zynia' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'zyniaApi', required: true }],
		properties,
	};

	methods = { listSearch, loadOptions, resourceMapping };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		const memo: Memo = { wabas: new Map(), templates: new Map() };

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				let results: IDataObject[];

				if (resource === 'phoneNumber' && operation === 'getAll') {
					results = await listPhoneNumbers.call(this, i);
				} else if (resource === 'template' && operation === 'getAll') {
					const wabaId = numericId.call(this, 'wabaId', 'WhatsApp Business Account', i);
					const returnAll = this.getNodeParameter('returnAll', i, false) as boolean;
					const limit = returnAll ? Infinity : (this.getNodeParameter('limit', i, 50) as number);
					const filters = this.getNodeParameter('filters', i, {}) as {
						name?: string;
						status?: string;
					};
					const qs: IDataObject = {};
					const status = filters.status ?? 'APPROVED';
					if (status !== 'ALL') qs.status = status;
					if (filters.name) qs.name = filters.name;
					results = await listTemplates.call(this, wabaId, qs, limit, i);
				} else if (resource === 'message' && operation === 'sendText') {
					results = [await sendText.call(this, i)];
				} else if (resource === 'message' && operation === 'sendTemplate') {
					results = [await sendTemplate.call(this, i, memo)];
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`Unsupported operation: ${resource} ${operation}`,
						{ itemIndex: i },
					);
				}

				for (const json of results) out.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: errorJson(error), pairedItem: { item: i } });
					continue;
				}
				throw error instanceof NodeApiError || error instanceof NodeOperationError
					? error
					: new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [out];
	}
}

/** What a failed item carries with Continue On Fail: the message, plus what n8n knows of the failure. */
function errorJson(error: unknown): IDataObject {
	const e = error as { message?: string; description?: unknown; httpCode?: unknown };
	const json: IDataObject = { error: e.message ?? String(error) };
	if (typeof e.description === 'string' && e.description) json.description = e.description;
	if (e.httpCode !== undefined && e.httpCode !== null && e.httpCode !== '')
		json.httpCode = String(e.httpCode);
	return json;
}

/**
 * The ID of a resource locator. The editor checks an ID typed by hand, but not one that an
 * expression gives, and the ID goes into the path of the request.
 */
function numericId(
	this: IExecuteFunctions,
	name: 'phoneNumberId' | 'wabaId',
	label: string,
	i: number,
): string {
	const id = String(this.getNodeParameter(name, i, '', { extractValue: true }) ?? '').trim();
	if (!/^\d+$/.test(id))
		throw new NodeOperationError(this.getNode(), `${label} must be an ID with digits only`, {
			itemIndex: i,
		});
	return id;
}

/** The recipient as digits only (a number typed with +, spaces or dashes, or an expression that gave a number). */
function recipient(this: IExecuteFunctions, i: number): string {
	const to = String(this.getNodeParameter('to', i) ?? '').replace(/\D/g, '');
	if (!to)
		throw new NodeOperationError(this.getNode(), 'The recipient phone number has no digits', {
			itemIndex: i,
			description: 'Use the number with country code, for example 5511999990000.',
		});
	return to;
}

/** Components (JSON) as an array, or undefined when it is empty or "[]" (not given). */
function parseComponents(
	this: IExecuteFunctions,
	value: unknown,
	i: number,
): unknown[] | undefined {
	const invalid = () =>
		new NodeOperationError(this.getNode(), 'Components (JSON) must be a JSON array', {
			itemIndex: i,
		});
	let parsed: unknown = value;
	if (typeof value === 'string') {
		const raw = value.trim();
		if (!raw || raw === '[]') return undefined;
		try {
			parsed = JSON.parse(raw);
		} catch {
			throw invalid();
		}
	}
	if (parsed === undefined || parsed === null) return undefined;
	if (!Array.isArray(parsed)) throw invalid();
	return parsed.length ? parsed : undefined;
}

function idempotencyHeaders(key: unknown): IDataObject {
	return typeof key === 'string' && key.trim() ? { 'Idempotency-Key': key.trim() } : {};
}

async function send(
	this: IExecuteFunctions,
	i: number,
	phoneNumberId: string,
	body: IDataObject,
	key: unknown,
) {
	const res = (await zyniaRequest.call(
		this,
		'POST',
		`/phone-numbers/${encodeURIComponent(phoneNumberId)}/messages`,
		{
			body,
			headers: idempotencyHeaders(key),
			itemIndex: i,
		},
	)) as ZyniaResponse<IDataObject>;
	const meta = sendMeta(res.headers);
	return meta ? { ...res.body, _zynia: meta } : res.body;
}

async function sendText(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const phoneNumberId = numericId.call(this, 'phoneNumberId', 'Phone Number', i);
	const options = this.getNodeParameter('textOptions', i, {}) as {
		previewUrl?: boolean;
		idempotencyKey?: string;
	};
	const body = {
		messaging_product: 'whatsapp',
		to: recipient.call(this, i),
		type: 'text',
		text: {
			body: this.getNodeParameter('text', i) as string,
			preview_url: options.previewUrl ?? false,
		},
	};
	return send.call(this, i, phoneNumberId, body, options.idempotencyKey);
}

async function sendTemplate(this: IExecuteFunctions, i: number, memo: Memo): Promise<IDataObject> {
	const node = this.getNode();
	const phoneNumberId = numericId.call(this, 'phoneNumberId', 'Phone Number', i);
	const to = recipient.call(this, i);
	const { name, language } = parseTemplateValue(this.getNodeParameter('template', i) as string);
	const options = this.getNodeParameter('templateOptions', i, {}) as {
		componentsJson?: unknown;
		idempotencyKey?: string;
	};

	const components = parseComponents.call(this, options.componentsJson, i);

	// Components (JSON) is the whole `components` of the message: nothing in the template
	// definition is needed, so skip the number and template lookups (Meta's management API
	// is rate limited).
	if (components) {
		return send.call(
			this,
			i,
			phoneNumberId,
			buildTemplateMessage({ name, language, components: [] }, to, {}, components),
			options.idempotencyKey,
		);
	}

	const waba = await remember(memo.wabas, phoneNumberId, () =>
		wabaOfNumber.call(this, phoneNumberId, i),
	);
	const template = await remember(memo.templates, `${waba}|${name}|${language}`, () =>
		findTemplate.call(this, waba, name, language, i),
	);
	if (!template)
		throw new NodeOperationError(node, `Template ${name} (${language}) was not found`, {
			itemIndex: i,
		});

	const mapper = this.getNodeParameter('variables', i, {}) as {
		value?: Record<string, unknown> | null;
	};
	const values: Values = Object.fromEntries(
		Object.entries(mapper.value ?? {}).map(([k, v]) => [
			k,
			v === null || v === undefined ? '' : String(v),
		]),
	);

	const reason = unsupportedReason(template.components);
	if (reason)
		throw new NodeOperationError(node, `Template not supported by this node (${reason})`, {
			itemIndex: i,
			description: 'Use the Components (JSON) option to send it.',
		});
	const missing = missingKeys(template, values);
	if (missing.length)
		throw new NodeOperationError(node, `Missing template variables: ${missing.join(', ')}`, {
			itemIndex: i,
		});

	return send.call(
		this,
		i,
		phoneNumberId,
		buildTemplateMessage(template, to, values),
		options.idempotencyKey,
	);
}
