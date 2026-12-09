import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { listPhoneNumbers, listTemplates } from './api';
import { properties } from './description';
import { listSearch, loadOptions, resourceMapping } from './methods';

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
