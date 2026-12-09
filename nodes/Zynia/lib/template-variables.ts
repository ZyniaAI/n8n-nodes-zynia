/**
 * The values a template needs at send time, from its components. Ported from the
 * gateway (src/contexts/templates/domain/variables.ts, 2b8cf2bf; Meta's template
 * components reference, checked there on 2026-11-26):
 *   - text header and body: {{1}}, {{2}}… (POSITIONAL) or {{first_name}} (NAMED);
 *   - media header (IMAGE, VIDEO, DOCUMENT, GIF): a media link or id;
 *   - location header: the location (not supported by this node);
 *   - URL button: one {{1}} at the end of the URL;
 *   - COPY_CODE button: the coupon code.
 */
export type TemplateVariable =
	| { component: 'header'; kind: 'text'; key: string; example: string | null }
	| { component: 'header'; kind: 'media'; format: string }
	| { component: 'header'; kind: 'location' }
	| { component: 'body'; kind: 'text'; key: string; example: string | null }
	| { component: 'button'; kind: 'url'; index: number; key: string; example: string | null }
	| { component: 'button'; kind: 'coupon_code'; index: number; example: string | null };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

const PLACEHOLDER = /\{\{\s*([a-z_][a-z0-9_]*|\d+)\s*\}\}/g;

/** Placeholder keys in order of first appearance. */
export function placeholders(text: string): string[] {
	const keys: string[] = [];
	for (const m of text.matchAll(PLACEHOLDER)) if (!keys.includes(m[1]!)) keys.push(m[1]!);
	return keys;
}

function exampleFor(key: string, positional: unknown, named: unknown): string | null {
	if (/^\d+$/.test(key)) {
		const list = Array.isArray(positional)
			? Array.isArray(positional[0])
				? (positional[0] as unknown[])
				: positional
			: [];
		return str(list[Number(key) - 1]);
	}
	const hit = (Array.isArray(named) ? named : []).find((p) => obj(p).param_name === key);
	return hit ? str(obj(hit).example) : null;
}

export function extractVariables(components: readonly unknown[]): TemplateVariable[] {
	const out: TemplateVariable[] = [];
	for (const raw of components) {
		const c = obj(raw);
		const type = String(c.type ?? '').toUpperCase();
		const example = obj(c.example);
		if (type === 'HEADER') {
			const format = String(c.format ?? 'TEXT').toUpperCase();
			if (format === 'TEXT') {
				for (const key of placeholders(str(c.text) ?? ''))
					out.push({
						component: 'header',
						kind: 'text',
						key,
						example: exampleFor(key, example.header_text, example.header_text_named_params),
					});
			} else if (format === 'LOCATION') out.push({ component: 'header', kind: 'location' });
			else out.push({ component: 'header', kind: 'media', format });
		} else if (type === 'BODY') {
			for (const key of placeholders(str(c.text) ?? ''))
				out.push({
					component: 'body',
					kind: 'text',
					key,
					example: exampleFor(key, example.body_text, example.body_text_named_params),
				});
		} else if (type === 'BUTTONS') {
			const buttons = Array.isArray(c.buttons) ? c.buttons : [];
			buttons.forEach((b, index) => {
				const button = obj(b);
				const btype = String(button.type ?? '').toUpperCase();
				const ex = Array.isArray(button.example) ? str(button.example[0]) : str(button.example);
				if (btype === 'URL') {
					const key = placeholders(str(button.url) ?? '')[0];
					if (key) out.push({ component: 'button', kind: 'url', index, key, example: ex });
				} else if (btype === 'COPY_CODE') {
					out.push({ component: 'button', kind: 'coupon_code', index, example: ex });
				}
			});
		}
	}
	return out;
}

const COMPONENTS = new Set(['HEADER', 'BODY', 'FOOTER', 'BUTTONS']);
const BUTTONS = new Set(['QUICK_REPLY', 'URL', 'PHONE_NUMBER', 'COPY_CODE']);

/** Why the node cannot build this template's parameters, or null when it can. */
export function unsupportedReason(components: readonly unknown[]): string | null {
	for (const raw of components) {
		const c = obj(raw);
		const type = String(c.type ?? '').toUpperCase();
		if (!COMPONENTS.has(type)) return `${type || 'unknown'} component`;
		if (type === 'HEADER' && String(c.format ?? '').toUpperCase() === 'LOCATION')
			return 'location header';
		if (type === 'BUTTONS')
			for (const b of Array.isArray(c.buttons) ? c.buttons : []) {
				const btype = String(obj(b).type ?? '').toUpperCase();
				if (!BUTTONS.has(btype)) return `${btype || 'unknown'} button`;
			}
	}
	return null;
}

/** The value key, as the gateway names it (`body.1`, `header.media`, `button.0.1`…). */
export function fieldKey(v: TemplateVariable): string {
	switch (v.kind) {
		case 'media':
			return 'header.media';
		case 'location':
			return 'header.location';
		case 'url':
			return `button.${v.index}.${v.key}`;
		case 'coupon_code':
			return `button.${v.index}.coupon_code`;
		default:
			return `${v.component}.${v.key}`;
	}
}

const capitalized = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const withExample = (label: string, example: string | null) =>
	example ? `${label} (e.g. ${example})` : label;

/** The label shown in the editor. */
export function fieldLabel(v: TemplateVariable): string {
	switch (v.kind) {
		case 'media':
			return `Header ${capitalized(v.format)} (URL or Media ID)`;
		case 'location':
			return 'Header Location';
		case 'url':
			return withExample(`Button ${v.index + 1} URL Suffix {{${v.key}}}`, v.example);
		case 'coupon_code':
			return withExample(`Button ${v.index + 1} Coupon Code`, v.example);
		default:
			return withExample(`${v.component === 'header' ? 'Header' : 'Body'} {{${v.key}}}`, v.example);
	}
}
