/**
 * Meta's template send body, from a template definition and the values by key.
 * Same rules as the gateway's buildTemplateMessage
 * (src/contexts/campaigns/domain/template-message.ts, 2b8cf2bf):
 *   body / header text   { type: 'text', text, parameter_name? }   (parameter_name for NAMED)
 *   media header         { type, [type]: { id } } for digits, { link } otherwise
 *   URL button           { type: 'button', sub_type: 'url', index: '<i>', parameters: [{ type: 'text', text }] }  (percent-encoded)
 *   copy-code button     { type: 'button', sub_type: 'copy_code', index: <i>, parameters: [{ type: 'coupon_code', coupon_code }] }
 * The gateway adds `messaging_account_id`; the node never sends it.
 */
import { extractVariables, fieldKey, type TemplateVariable } from './template-variables';

/** What GET /v1/wabas/{wabaId}/message_templates returns for one template (the fields the node asks for). */
export interface TemplateDefinition {
	name: string;
	language: string;
	parameter_format?: string;
	components: unknown[];
}

type Param = Record<string, unknown>;
export interface TemplateComponentParams {
	type: 'header' | 'body' | 'button';
	sub_type?: 'url' | 'copy_code';
	index?: string | number;
	parameters: Param[];
}

export type Values = Record<string, string>;

const named = (def: TemplateDefinition) =>
	String(def.parameter_format ?? '').toUpperCase() === 'NAMED';

function textVars(def: TemplateDefinition, vars: TemplateVariable[], component: 'header' | 'body') {
	const list = vars.filter(
		(v): v is Extract<TemplateVariable, { kind: 'text' }> =>
			v.component === component && v.kind === 'text',
	);
	return named(def) ? list : [...list].sort((a, b) => Number(a.key) - Number(b.key));
}

function textParam(def: TemplateDefinition, key: string, value: string): Param {
	return named(def)
		? { type: 'text', parameter_name: key, text: value }
		: { type: 'text', text: value };
}

export function buildTemplateComponents(
	def: TemplateDefinition,
	values: Values,
): TemplateComponentParams[] {
	const vars = extractVariables(def.components);
	const value = (key: string) => values[key] ?? '';
	const components: TemplateComponentParams[] = [];

	const media = vars.find(
		(v): v is Extract<TemplateVariable, { kind: 'media' }> => v.kind === 'media',
	);
	const headerText = textVars(def, vars, 'header');
	if (media) {
		const type = media.format.toLowerCase();
		const ref = value('header.media').trim();
		components.push({
			type: 'header',
			parameters: [{ type, [type]: /^\d+$/.test(ref) ? { id: ref } : { link: ref } }],
		});
	} else if (headerText.length) {
		components.push({
			type: 'header',
			parameters: headerText.map((v) => textParam(def, v.key, value(`header.${v.key}`))),
		});
	}

	const body = textVars(def, vars, 'body');
	if (body.length)
		components.push({
			type: 'body',
			parameters: body.map((v) => textParam(def, v.key, value(`body.${v.key}`))),
		});

	for (const v of vars) {
		if (v.kind === 'url') {
			const text = encodeURIComponent(value(`button.${v.index}.${v.key}`));
			components.push({
				type: 'button',
				sub_type: 'url',
				index: String(v.index),
				parameters: [
					named(def) && !/^\d+$/.test(v.key)
						? { type: 'text', parameter_name: v.key, text }
						: { type: 'text', text },
				],
			});
		} else if (v.kind === 'coupon_code') {
			components.push({
				type: 'button',
				sub_type: 'copy_code',
				index: v.index,
				parameters: [{ type: 'coupon_code', coupon_code: value(`button.${v.index}.coupon_code`) }],
			});
		}
	}
	return components;
}

/** The send body; `components` replaces the built ones when given (the Components (JSON) option). */
export function buildTemplateMessage(
	def: TemplateDefinition,
	to: string,
	values: Values,
	components?: unknown[],
) {
	return {
		messaging_product: 'whatsapp',
		recipient_type: 'individual',
		to,
		type: 'template',
		template: {
			name: def.name,
			language: { code: def.language },
			components: components ?? buildTemplateComponents(def, values),
		},
	};
}

/** Keys the template needs that have no value (blank counts as none). */
export function missingKeys(def: TemplateDefinition, values: Values): string[] {
	return extractVariables(def.components)
		.map(fieldKey)
		.filter((key) => !(values[key] ?? '').trim());
}
