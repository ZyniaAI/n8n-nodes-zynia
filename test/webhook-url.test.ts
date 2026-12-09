import { describe, expect, it } from 'vitest';
import { checkWebhookUrl, normaliseUrl } from '../nodes/Zynia/lib/webhook-url';

describe('checkWebhookUrl (the gateway rules)', () => {
	it('accepts a public HTTPS URL, with or without the default port', () => {
		expect(checkWebhookUrl('https://n8n.example.com/webhook/abc/webhook')).toEqual({
			ok: true,
			url: 'https://n8n.example.com/webhook/abc/webhook',
		});
		expect(checkWebhookUrl('https://N8N.example.com:443/w')).toEqual({
			ok: true,
			url: 'https://n8n.example.com/w',
		});
	});

	it.each([
		['not a URL', 'nope', 'invalid'],
		['http', 'http://n8n.example.com/w', 'https'],
		['credentials', 'https://u:p@n8n.example.com/w', 'credentials'],
		['another port', 'https://n8n.example.com:5678/w', 'port'],
		['localhost', 'https://localhost/w', 'local'],
		['.internal', 'https://n8n.internal/w', 'local'],
		['a private IPv4', 'https://192.168.1.5/w', 'private'],
		['a mapped IPv6', 'https://[::ffff:127.0.0.1]/w', 'private'],
		['a very long URL', `https://n8n.example.com/${'a'.repeat(2100)}`, 'tooLong'],
	])('refuses %s', (_label, url, reason) => {
		expect(checkWebhookUrl(url)).toEqual({ ok: false, reason });
	});
});

describe('normaliseUrl', () => {
	it('writes the URL as the gateway stores it', () => {
		expect(normaliseUrl('https://N8N.Example.com:443')).toBe('https://n8n.example.com/');
		expect(normaliseUrl('not a url')).toBe('not a url');
	});
});
