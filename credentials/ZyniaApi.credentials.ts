import type {
	ICredentialDataDecryptedObject,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	IHttpRequestOptions,
	INodeProperties,
} from 'n8n-workflow';
import {
	BASE_URL_HELP,
	BASE_URL_NOT_HTTPS,
	gatewayBaseUrl,
	goesOverHttps,
	REQUEST_NOT_HTTPS,
} from '../nodes/Zynia/lib/base-url';

export class ZyniaApi implements ICredentialType {
	name = 'zyniaApi';

	displayName = 'Zynia API';

	icon: Icon = {
		light: 'file:../nodes/Zynia/zynia.svg',
		dark: 'file:../nodes/Zynia/zynia.dark.svg',
	};

	documentationUrl = 'https://github.com/ZyniaAI/n8n-nodes-zynia#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Create it in Zynia under Developer › API keys. "Webhooks only" is enough for the trigger; the actions need "Full access".',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://gateway.zynia.io',
			required: true,
			description: 'Change only to use another Zynia environment. It must start with https://.',
		},
	];

	/**
	 * The key as a bearer token. Every request of the nodes, the credential test and the HTTP
	 * Request node with this credential pass here, so the key is never attached when the Base URL
	 * or the request itself is not HTTPS.
	 */
	async authenticate(
		credentials: ICredentialDataDecryptedObject,
		requestOptions: IHttpRequestOptions,
	): Promise<IHttpRequestOptions> {
		if (!gatewayBaseUrl(credentials.baseUrl))
			throw new Error(`${BASE_URL_NOT_HTTPS}. ${BASE_URL_HELP}`);
		if (!goesOverHttps(requestOptions)) throw new Error(REQUEST_NOT_HTTPS);
		requestOptions.headers = {
			...requestOptions.headers,
			Authorization: `Bearer ${String(credentials.apiKey)}`,
		};
		return requestOptions;
	}

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.trim().replace(/\\/+$/, "")}}',
			url: '/v1/webhooks',
			method: 'GET',
		},
	};
}
