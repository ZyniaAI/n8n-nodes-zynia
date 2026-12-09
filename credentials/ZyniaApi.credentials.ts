import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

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
			description: 'Change only to use another Zynia environment',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}',
			url: '/v1/webhooks',
			method: 'GET',
		},
	};
}
