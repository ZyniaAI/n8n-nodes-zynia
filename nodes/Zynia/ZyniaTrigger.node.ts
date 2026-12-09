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
import { zyniaRequest } from './transport';

const forget = (data: IDataObject) => {
	delete data.webhookId;
	delete data.webhookSecret;
};
const subscriptionPath = (id: string) => `/webhooks/${encodeURIComponent(id)}`;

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
				if (typeof data.webhookId !== 'string') return false;
				const res = await zyniaRequest.call(this, 'GET', subscriptionPath(data.webhookId), {
					allow: [404],
				});
				if (res.status === 404) {
					forget(data);
					return false;
				}
				const subscription = res.body as { url?: string; events?: string[] };
				const events = this.getNodeParameter('events', []) as string[];
				if (
					subscription.url === this.getNodeWebhookUrl('default') &&
					sameSet(subscription.events ?? [], events)
				)
					return true;
				await zyniaRequest.call(this, 'DELETE', subscriptionPath(data.webhookId), { allow: [404] });
				forget(data);
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const url = this.getNodeWebhookUrl('default') ?? '';
				const events = this.getNodeParameter('events', []) as string[];
				if (!events.length)
					throw new NodeOperationError(this.getNode(), 'Choose at least one event');
				if (!/^https:\/\//.test(url) || /^https:\/\/(localhost|127\.|\[::1\])/.test(url))
					throw new NodeOperationError(
						this.getNode(),
						'n8n must be reachable at a public HTTPS URL',
						{
							description:
								'Zynia only delivers to public HTTPS URLs. Set WEBHOOK_URL on your n8n instance, or start n8n with a tunnel.',
						},
					);
				const description = `n8n: ${this.getWorkflow().name ?? ''}`.slice(0, 100);
				const res = await zyniaRequest.call(this, 'POST', '/webhooks', {
					body: { url, events, description },
				});
				const created = res.body as { id: string; secret: string };
				const data = this.getWorkflowStaticData('node');
				data.webhookId = created.id;
				data.webhookSecret = created.secret;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (typeof data.webhookId === 'string')
					await zyniaRequest.call(this, 'DELETE', subscriptionPath(data.webhookId), {
						allow: [404],
					});
				forget(data);
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const request = this.getRequestObject();
		if (!request.rawBody) await request.readRawBody();
		const headers = this.getHeaderData() as IDataObject;
		const data = this.getWorkflowStaticData('node');
		const secret = typeof data.webhookSecret === 'string' ? data.webhookSecret : '';
		const signature =
			typeof headers['x-zynia-signature'] === 'string' ? headers['x-zynia-signature'] : undefined;

		if (!verifySignature(secret, signature, request.rawBody)) {
			this.getResponseObject().status(401).json({ error: 'invalid_signature' });
			return { noWebhookResponse: true };
		}

		return {
			workflowData: [[{ json: { ...this.getBodyData(), _zynia: deliveryMeta(headers) } }]],
		};
	}
}
