import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { eventOptions, sameSet } from './lib/events';
import { deliveryMeta } from './lib/headers';
import { verifySignature } from './lib/signature';
import { checkWebhookUrl, normaliseUrl, type UrlRejection } from './lib/webhook-url';
import { zyniaRequest } from './transport';

/**
 * While the workflow is active, "Listen for test event" runs these hooks with the test URL.
 * The test subscription keeps its own id, secret and URL, so it never touches the production one.
 */
interface Keys {
	id: 'webhookId' | 'testWebhookId';
	secret: 'webhookSecret' | 'testWebhookSecret';
	url?: 'testWebhookUrl';
}
const PRODUCTION: Keys = { id: 'webhookId', secret: 'webhookSecret' };
const TEST: Keys = { id: 'testWebhookId', secret: 'testWebhookSecret', url: 'testWebhookUrl' };
/** checkExists, create and webhook() run in 'manual' mode for a test webhook. */
const keysFor = (ctx: { getMode(): string }): Keys =>
	ctx.getMode() === 'manual' ? TEST : PRODUCTION;
/**
 * n8n deletes test and production webhooks alike in 'internal' mode (TestWebhooks and
 * ActiveWorkflowManager, n8n 3.5), so delete tells them apart by URL: for a test webhook,
 * the hook's URL is the test URL that create stored.
 */
const keysForDelete = (ctx: IHookFunctions, data: IDataObject): Keys =>
	ctx.getMode() === 'manual' ||
	(typeof data.testWebhookUrl === 'string' &&
		data.testWebhookUrl === normaliseUrl(ctx.getNodeWebhookUrl('default') ?? ''))
		? TEST
		: PRODUCTION;
const forget = (data: IDataObject, keys: Keys) => {
	delete data[keys.id];
	delete data[keys.secret];
	if (keys.url) delete data[keys.url];
};
const subscriptionPath = (id: string) => `/webhooks/${encodeURIComponent(id)}`;

const URL_HELP =
	'Zynia only delivers to public HTTPS URLs on port 443. Set WEBHOOK_URL on your n8n instance to one, or start n8n with a tunnel.';
const REJECTIONS: Record<UrlRejection, string> = {
	invalid: 'n8n must be reachable at a public HTTPS URL',
	https: 'n8n must be reachable at a public HTTPS URL',
	local: 'n8n must be reachable at a public HTTPS URL',
	private: 'n8n must be reachable at a public HTTPS URL',
	credentials: 'The n8n webhook URL must not contain a username or password',
	port: 'Zynia only delivers webhooks to HTTPS on port 443, and this n8n URL uses another port',
	tooLong: 'The n8n webhook URL is too long (the limit is 2048 characters)',
};

export class ZyniaTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Zynia Trigger',
		name: 'zyniaTrigger',
		icon: { light: 'file:zynia.svg', dark: 'file:zynia.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{($parameter["events"] || []).join(", ")}}',
		description: 'Starts the workflow on WhatsApp and Zynia events',
		defaults: { name: 'Zynia Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'zyniaApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: [],
				options: eventOptions,
				description: 'The events that start the workflow',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const keys = keysFor(this);
				const id = data[keys.id];
				if (typeof id !== 'string') return false;
				// Before the GET, which can throw: n8n then deletes the test webhook in 'internal'
				// mode, and only this URL tells delete it is the test one (as in create).
				if (keys.url) data[keys.url] = normaliseUrl(this.getNodeWebhookUrl('default') ?? '');
				const res = await zyniaRequest.call(this, 'GET', subscriptionPath(id), {
					allow: [404],
				});
				if (res.status === 404) {
					forget(data, keys);
					return false;
				}
				const subscription = res.body as { url?: string; events?: string[] };
				const events = this.getNodeParameter('events', []) as string[];
				if (
					normaliseUrl(subscription.url ?? '') ===
						normaliseUrl(this.getNodeWebhookUrl('default') ?? '') &&
					sameSet(subscription.events ?? [], events)
				)
					return true;
				await zyniaRequest.call(this, 'DELETE', subscriptionPath(id), { allow: [404] });
				forget(data, keys);
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const keys = keysFor(this);
				// First, so that the delete n8n runs when create throws finds the test keys.
				if (keys.url) data[keys.url] = normaliseUrl(this.getNodeWebhookUrl('default') ?? '');
				const events = this.getNodeParameter('events', []) as string[];
				if (!events.length)
					throw new NodeOperationError(this.getNode(), 'Choose at least one event');
				const check = checkWebhookUrl(this.getNodeWebhookUrl('default') ?? '');
				if (!check.ok)
					throw new NodeOperationError(this.getNode(), REJECTIONS[check.reason], {
						description: URL_HELP,
					});
				const description = `n8n: ${this.getWorkflow().name ?? ''}`.slice(0, 100);
				const res = await zyniaRequest.call(this, 'POST', '/webhooks', {
					body: { url: check.url, events, description },
				});
				const created = res.body as { id: string; secret: string };
				data[keys.id] = created.id;
				data[keys.secret] = created.secret;
				if (keys.url) data[keys.url] = check.url;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const keys = keysForDelete(this, data);
				const id = data[keys.id];
				// 404: already gone. 401/403: the key was revoked, so the gateway no longer lets us (or
				// anyone with it) manage the subscription; keeping the id would only block deactivation.
				if (typeof id === 'string')
					await zyniaRequest.call(this, 'DELETE', subscriptionPath(id), {
						allow: [401, 403, 404],
					});
				forget(data, keys);
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const request = this.getRequestObject();
		if (!request.rawBody) await request.readRawBody();
		const headers = this.getHeaderData() as IDataObject;
		const data = this.getWorkflowStaticData('node');
		const stored = data[keysFor(this).secret];
		const secret = typeof stored === 'string' ? stored : '';
		const signature =
			typeof headers['x-zynia-signature'] === 'string' ? headers['x-zynia-signature'] : undefined;

		if (!verifySignature(secret, signature, request.rawBody ?? Buffer.alloc(0))) {
			this.getResponseObject().status(401).json({ error: 'invalid_signature' });
			return { noWebhookResponse: true };
		}

		return {
			workflowData: [[{ json: { ...this.getBodyData(), _zynia: deliveryMeta(headers) } }]],
		};
	}
}
