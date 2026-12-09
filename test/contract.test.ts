/**
 * The gateway routes the nodes call (spec, "Pontos da API do gateway usados"),
 * checked against contract/openapi.json. Refresh with `npm run contract -- https://gateway.zynia.io`.
 */
import { describe, expect, it } from 'vitest';
import doc from '../contract/openapi.json';
import { EVENT_TYPES } from '../nodes/Zynia/lib/events';

type Doc = {
	paths: Record<string, Record<string, { operationId?: string }>>;
	components: { schemas: Record<string, { enum?: string[] }> };
};
const api = doc as unknown as Doc;

const USED: Array<[method: string, path: string, operationId: string]> = [
	['get', '/webhooks', 'listWebhookSubscriptions'],
	['post', '/webhooks', 'createWebhookSubscription'],
	['get', '/webhooks/{id}', 'getWebhookSubscription'],
	['delete', '/webhooks/{id}', 'deleteWebhookSubscription'],
	['get', '/phone-numbers', 'listPhoneNumbers'],
	['post', '/phone-numbers/{pnid}/messages', 'sendMessage'],
	['get', '/wabas', 'listWabas'],
	['get', '/wabas/{wabaId}/message_templates', 'listTemplates'],
];

describe('gateway contract', () => {
	it.each(USED)('%s %s is %s', (method, path, operationId) => {
		expect(api.paths[path]?.[method]?.operationId).toBe(operationId);
	});

	it('has the same event catalog', () => {
		expect(api.components.schemas.WebhookEventType?.enum).toEqual([...EVENT_TYPES]);
	});
});
