/**
 * A stand-in for n8n's `this` in node methods: parameters, static data, credentials and
 * a queue of HTTP answers. Every request the node makes is recorded in `calls`.
 */
import { vi } from 'vitest';

export interface Answer {
	statusCode: number;
	body?: unknown;
	headers?: Record<string, string>;
}

export interface FakeOptions {
	params?: Record<string, unknown>;
	items?: number;
	staticData?: Record<string, unknown>;
	answers?: Answer[];
	webhookUrl?: string;
	workflowName?: string;
	continueOnFail?: boolean;
	credentials?: Record<string, unknown>;
	/** The id of the node's saved credential (n8n's `node.credentials.zyniaApi.id`); null for none. */
	credentialId?: string | null;
	/** n8n's execution mode; hooks run in 'manual' while the user listens for a test event. */
	mode?: 'manual' | 'trigger' | 'webhook' | 'internal';
}

const NODE = {
	id: 'node-1',
	name: 'Zynia',
	type: '@zyniatech/n8n-nodes-zynia.zynia',
	typeVersion: 1,
	position: [0, 0] as [number, number],
	parameters: {},
};

/** n8n resource locators come as { __rl, mode, value }; extractValue returns the value. */
export const rl = (value: string, mode = 'list') => ({ __rl: true, mode, value });

export function fakeContext(o: FakeOptions = {}) {
	const calls: Array<Record<string, unknown>> = [];
	const answers = [...(o.answers ?? [])];
	const staticData = o.staticData ?? {};
	const read = (name: string, fallback?: unknown, options?: { extractValue?: boolean }) => {
		const value = name in (o.params ?? {}) ? o.params![name] : fallback;
		if (options?.extractValue && value && typeof value === 'object' && '__rl' in (value as object))
			return (value as { value: unknown }).value;
		return value;
	};
	const ctx = {
		calls,
		staticData,
		getNode: () => {
			const id = o.credentialId === undefined ? 'cred-1' : o.credentialId;
			return id === null ? NODE : { ...NODE, credentials: { zyniaApi: { id, name: 'Zynia API' } } };
		},
		getWorkflow: () => ({ id: 'wf-1', name: o.workflowName ?? 'Leads', active: false }),
		getCredentials: vi.fn(
			async () => o.credentials ?? { apiKey: 'zgw_test', baseUrl: 'https://gw.test/' },
		),
		getInputData: () => Array.from({ length: o.items ?? 1 }, () => ({ json: {} })),
		getNodeParameter: (
			name: string,
			indexOrFallback?: unknown,
			fallback?: unknown,
			options?: { extractValue?: boolean },
		) =>
			typeof indexOrFallback === 'number'
				? read(name, fallback, options)
				: read(name, indexOrFallback, fallback as { extractValue?: boolean }),
		getCurrentNodeParameter: (name: string, options?: { extractValue?: boolean }) =>
			read(name, undefined, options),
		getMode: () => o.mode ?? 'trigger',
		getWorkflowStaticData: () => staticData,
		getNodeWebhookUrl: () => o.webhookUrl ?? 'https://n8n.test/webhook/abc/webhook',
		continueOnFail: () => o.continueOnFail ?? false,
		helpers: {
			httpRequestWithAuthentication: vi.fn(
				async (_type: string, request: Record<string, unknown>) => {
					calls.push(request);
					const next = answers.shift();
					if (!next)
						throw new Error(`unexpected request ${String(request.method)} ${String(request.url)}`);
					return {
						statusCode: next.statusCode,
						body: next.body ?? '',
						headers: next.headers ?? {},
					};
				},
			),
		},
	};
	return ctx;
}
