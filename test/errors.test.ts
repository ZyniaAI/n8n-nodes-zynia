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

	it('explains each consent reason', () => {
		const optedOut = describeFailure(409, gw('consent_required', { reason: 'opted_out' }));
		expect(optedOut.description).toContain('opted out');
		const noOptIn = describeFailure(409, gw('consent_required', { reason: 'no_opt_in' }));
		expect(noOptIn.description).toContain('no opt-in on record');
		expect(noOptIn.description).not.toContain('not in the catalog');
		expect(describeFailure(409, gw('consent_required')).description).toContain('Reason: unknown.');
	});

	it('gives a generic headline, the gateway message and the wait on a rate limit', () => {
		const f = describeFailure(429, gw('rate_limited'), { 'retry-after': '7' });
		expect(f.message).toBe('Rate limit reached');
		expect(f.description).toContain('gateway says rate_limited');
		expect(f.description).toContain('7 seconds');
		expect(f.description).toContain('Retry On Fail');
	});

	it('still helps on a rate limit without Retry-After', () => {
		const f = describeFailure(429, gw('rate_limited'));
		expect(f.description).toContain('Try again shortly');
		expect(f.description).not.toContain('undefined');
		expect(describeFailure(429, gw('rate_limited'), {}).message).toBe('Rate limit reached');
	});

	it("explains Meta's call limit and says Retry On Fail will not outlast it", () => {
		const f = describeFailure(429, gw('meta_rate_limited'), { 'retry-after': '120' });
		expect(f.message).toBe("Meta's call limit for this WhatsApp Business Account is reached");
		expect(f.description).toContain('gateway says meta_rate_limited');
		expect(f.description).toContain('Try again in 120 seconds');
		expect(f.description).toContain('Retry On Fail will not outlast it');
		expect(f.description).toContain('up to an hour');
	});

	it("explains Meta's call limit without Retry-After or a gateway message", () => {
		const f = describeFailure(429, { error: { code: 'meta_rate_limited' } });
		expect(f.description).toContain('Try again later');
		expect(f.description).not.toContain('undefined');
		expect(f.description).not.toMatch(/^\s/);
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

	it('reads a Meta error without error_user_msg', () => {
		expect(
			describeFailure(400, {
				error: { message: 'Param is invalid', type: 'OAuthException', code: 100 },
			}),
		).toEqual({ message: 'WhatsApp error 100: Param is invalid' });
		expect(describeFailure(400, { error: { code: 131000 } })).toEqual({
			message: 'WhatsApp error 131000: request rejected',
		});
	});

	it('maps the gateway answers that carry a bare string instead of a code', () => {
		// The gateway's app-wide not-found and error handlers answer { error: '<string>' }.
		expect(describeFailure(404, { error: 'not_found' }).message).toBe('Route not found');
		expect(describeFailure(500, { error: 'internal_error' }).message).toBe(
			'Zynia had an internal error',
		);
		expect(describeFailure(403, { error: 'forbidden' })).toEqual({
			message: 'Zynia API error (HTTP 403, forbidden)',
		});
	});

	it('reads a 404 and a 403 with no code', () => {
		expect(describeFailure(404, {})).toEqual({ message: 'Zynia API error (HTTP 404)' });
		expect(describeFailure(403, {})).toEqual({ message: 'Zynia API error (HTTP 403)' });
		expect(describeFailure(404, { error: { message: 'No such thing' } })).toEqual({
			message: 'Zynia API error (HTTP 404)',
			description: 'No such thing',
		});
		expect(describeFailure(403, { error: { message: 'Not yours' } }).description).toBe('Not yours');
	});

	it('survives null and undefined bodies', () => {
		expect(describeFailure(500, null)).toEqual({ message: 'Zynia API error (HTTP 500)' });
		expect(describeFailure(500, undefined)).toEqual({ message: 'Zynia API error (HTTP 500)' });
		expect(describeFailure(401, null).message).toBe('Invalid or revoked API key');
	});

	it('survives a body that is not JSON', () => {
		expect(describeFailure(502, '<html>bad gateway</html>')).toEqual({
			message: 'Zynia API error (HTTP 502)',
		});
	});
});
