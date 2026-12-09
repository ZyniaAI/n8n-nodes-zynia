import { describe, expect, it } from 'vitest';
import { describeFailure } from '../nodes/Zynia/lib/errors';

const gw = (code: string, extra: Record<string, unknown> = {}) => ({
	error: { type: 'GatewayError', code, message: `gateway says ${code}`, ...extra },
});

describe('describeFailure', () => {
	it('explains a bad key and a webhooks-only key', () => {
		expect(describeFailure(401, gw('unauthorized')).message).toBe('Invalid or revoked API key');
		const scope = describeFailure(403, gw('insufficient_scope'));
		expect(scope.message).toBe('This API key only allows webhooks');
		expect(scope.description).toContain('Full access');
	});

	it('explains consent, with the reason and the detail', () => {
		const f = describeFailure(
			409,
			gw('consent_required', { reason: 'opt_in_not_confirmed', detail: 'template_unknown' }),
		);
		expect(f.message).toBe('The recipient has not consented to this template');
		expect(f.description).toContain('confirmed');
		expect(f.description).toContain('not in the catalog');
	});

	it('gives the wait on a rate limit', () => {
		expect(describeFailure(429, gw('rate_limited'), { 'retry-after': '7' }).description).toContain(
			'7 seconds',
		);
	});

	it('explains the other gateway codes it knows', () => {
		for (const code of [
			'phone_number_suspended',
			'phone_number_not_ready',
			'phone_number_offboarded',
			'idempotency_conflict',
			'subscription_limit',
			'api_key_rotated',
			'phone_number_not_found',
			'waba_not_found',
		]) {
			const f = describeFailure(code.endsWith('not_found') ? 404 : 409, gw(code));
			expect(f.message, code).not.toMatch(/^Zynia API error/);
		}
	});

	it('shows the gateway message for an unknown code', () => {
		expect(describeFailure(400, gw('invalid_request'))).toEqual({
			message: 'Invalid request',
			description: 'gateway says invalid_request',
		});
		expect(describeFailure(418, gw('teapot'))).toEqual({
			message: 'Zynia API error (HTTP 418, teapot)',
			description: 'gateway says teapot',
		});
	});

	it('reads a Meta error', () => {
		expect(
			describeFailure(400, {
				error: {
					message: '(#132001) Template name does not exist in the translation',
					type: 'OAuthException',
					code: 132001,
					error_user_msg: 'template name (x) does not exist in pt_BR',
					fbtrace_id: 'A1',
				},
			}),
		).toEqual({
			message: 'WhatsApp error 132001: (#132001) Template name does not exist in the translation',
			description: 'template name (x) does not exist in pt_BR',
		});
	});

	it('survives a body that is not JSON', () => {
		expect(describeFailure(502, '<html>bad gateway</html>')).toEqual({
			message: 'Zynia API error (HTTP 502)',
		});
	});
});
