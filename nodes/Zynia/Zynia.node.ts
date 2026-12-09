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
import { buildTemplateMessage, missingKeys, type Values } from './lib/template-message';
import { unsupportedReason } from './lib/template-variables';
import { listSearch, loadOptions, resourceMapping } from './methods';
import { zyniaRequest, type ZyniaResponse } from './transport';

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

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				let results: IDataObject[];

				if (resource === 'phoneNumber' && operation === 'getAll') {
					results = await listPhoneNumbers.call(this, i);
				} else if (resource === 'template' && operation === 'getAll') {
					const wabaId = this.getNodeParameter('wabaId', i, '', { extractValue: true }) as string;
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
					results = [await sendTemplate.call(this, i)];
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
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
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

const digits = (to: string) => to.replace(/[^\d]/g, '');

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
	const phoneNumberId = this.getNodeParameter('phoneNumberId', i, '', {
		extractValue: true,
	}) as string;
	const options = this.getNodeParameter('textOptions', i, {}) as {
		previewUrl?: boolean;
		idempotencyKey?: string;
	};
	const body = {
		messaging_product: 'whatsapp',
		to: digits(this.getNodeParameter('to', i) as string),
		type: 'text',
		text: {
			body: this.getNodeParameter('text', i) as string,
			preview_url: options.previewUrl ?? false,
		},
	};
	return send.call(this, i, phoneNumberId, body, options.idempotencyKey);
}

async function sendTemplate(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const node = this.getNode();
	const phoneNumberId = this.getNodeParameter('phoneNumberId', i, '', {
		extractValue: true,
	}) as string;
	const to = digits(this.getNodeParameter('to', i) as string);
	const { name, language } = parseTemplateValue(this.getNodeParameter('template', i) as string);
	const options = this.getNodeParameter('templateOptions', i, {}) as {
		componentsJson?: string;
		idempotencyKey?: string;
	};

	const waba = await wabaOfNumber.call(this, phoneNumberId, i);
	const template = await findTemplate.call(this, waba, name, language, i);
	if (!template)
		throw new NodeOperationError(node, `Template ${name} (${language}) was not found`, {
			itemIndex: i,
		});

	let components: unknown[] | undefined;
	const raw = (options.componentsJson ?? '').trim();
	if (raw && raw !== '[]') {
		let parsed: unknown;
		try {
			parsed =
				typeof options.componentsJson === 'string' ? JSON.parse(raw) : options.componentsJson;
		} catch {
			throw new NodeOperationError(node, 'Components (JSON) must be a JSON array', {
				itemIndex: i,
			});
		}
		if (!Array.isArray(parsed))
			throw new NodeOperationError(node, 'Components (JSON) must be a JSON array', {
				itemIndex: i,
			});
		components = parsed;
	}

	const mapper = this.getNodeParameter('variables', i, {}) as {
		value?: Record<string, unknown> | null;
	};
	const values: Values = Object.fromEntries(
		Object.entries(mapper.value ?? {}).map(([k, v]) => [
			k,
			v === null || v === undefined ? '' : String(v),
		]),
	);

	if (!components) {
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
	}

	return send.call(
		this,
		i,
		phoneNumberId,
		buildTemplateMessage(template, to, values, components),
		options.idempotencyKey,
	);
}
