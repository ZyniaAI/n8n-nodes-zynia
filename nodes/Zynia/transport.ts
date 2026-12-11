import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { BASE_URL_HELP, BASE_URL_NOT_HTTPS, gatewayBaseUrl } from './lib/base-url';
import { describeFailure } from './lib/errors';

type Context = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

export interface ZyniaResponse<T = unknown> {
	status: number;
	body: T;
	headers: IDataObject;
}

export interface ZyniaRequestOptions {
	body?: IDataObject;
	qs?: IDataObject;
	headers?: IDataObject;
	/** Error statuses the caller handles itself (for example 404 on a lookup). */
	allow?: number[];
	itemIndex?: number;
}

/** The one HTTP call of the package: /v1 of the credential's gateway, with the API key. */
export async function zyniaRequest<T = unknown>(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	options: ZyniaRequestOptions = {},
): Promise<ZyniaResponse<T>> {
	const credentials = await this.getCredentials('zyniaApi');
	const baseURL = gatewayBaseUrl(credentials.baseUrl);
	if (!baseURL)
		throw new NodeOperationError(this.getNode(), BASE_URL_NOT_HTTPS, {
			description: BASE_URL_HELP,
			itemIndex: options.itemIndex,
		});
	const response = (await this.helpers.httpRequestWithAuthentication.call(this, 'zyniaApi', {
		method,
		baseURL,
		url: `/v1${path}`,
		body: options.body,
		qs: options.qs,
		headers: options.headers,
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as { statusCode: number; body: T; headers: IDataObject };

	const { statusCode, body, headers } = response;
	if ((statusCode >= 200 && statusCode < 300) || options.allow?.includes(statusCode))
		return { status: statusCode, body, headers };

	const failure = describeFailure(statusCode, body, headers);
	const errorBody = body && typeof body === 'object' ? (body as unknown as JsonObject) : {};
	throw new NodeApiError(this.getNode(), errorBody, {
		message: failure.message,
		description: failure.description,
		httpCode: String(statusCode),
		itemIndex: options.itemIndex,
	});
}
