/** A gateway or Meta error answer, turned into what the n8n user reads. Never includes the API key or the sent body. */
export interface Failure {
	message: string;
	description?: string;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const text = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

const REASONS: Record<string, string> = {
	opted_out: 'The contact opted out.',
	no_opt_in: 'There is no opt-in on record for this contact.',
	opt_in_not_confirmed:
		'The opt-in was declared (import, API or by hand), and marketing needs one the contact confirmed.',
};

const KNOWN: Record<string, Failure> = {
	unauthorized: {
		message: 'Invalid or revoked API key',
		description: 'Create a key in Zynia under Developer › API keys and update the credential.',
	},
	insufficient_scope: {
		message: 'This API key only allows webhooks',
		description:
			'Sending messages and listing numbers or templates need a key with Full access. Create one in Zynia under Developer › API keys.',
	},
	phone_number_suspended: {
		message: 'The phone number is suspended by your plan',
		description: 'It still receives messages; sending resumes when the plan has room for it.',
	},
	phone_number_not_ready: {
		message: 'The phone number is not ready to send yet',
		description: 'Finish connecting it in Zynia.',
	},
	phone_number_offboarded: {
		message: 'The phone number left the Cloud API from the WhatsApp Business app',
		description: 'It still receives messages; sending resumes when it reconnects.',
	},
	idempotency_conflict: {
		message: 'A request with this idempotency key is still in progress',
		description: 'Wait for it to finish, or use another key.',
	},
	subscription_limit: {
		message: 'Your company already has 50 webhook subscriptions created by the API',
		description: 'Deactivate unused ones in Zynia under Developer › Webhooks.',
	},
	api_key_rotated: {
		message: 'This API key was rotated',
		description: 'Update the credential with the new key, then activate the workflow again.',
	},
	phone_number_not_found: {
		message: 'Phone number not found',
		description: 'It is not one of the numbers of this API key.',
	},
	waba_not_found: {
		message: 'WhatsApp Business Account not found',
		description: 'It is not one of the accounts of this API key.',
	},
	webhook_not_found: { message: 'Webhook subscription not found' },
	invalid_request: { message: 'Invalid request' },
	// Answers outside the GatewayError shape: `{ "error": "not_found" }` for an unknown route.
	not_found: {
		message: 'Route not found',
		description: 'Check the gateway URL in the credential.',
	},
	internal_error: {
		message: 'Zynia had an internal error',
		description: 'Try again shortly.',
	},
};

export function describeFailure(status: number, body: unknown, headers: Obj = {}): Failure {
	const raw = obj(body).error;
	const error = obj(raw);
	// Some gateway answers carry a bare string: `{ "error": "not_found" }`.
	const code = typeof raw === 'string' && raw ? raw : error.code;

	if (typeof code === 'number') {
		const failure: Failure = {
			message: `WhatsApp error ${code}: ${text(error.message) ?? 'request rejected'}`,
		};
		const user = text(error.error_user_msg);
		if (user) failure.description = user;
		return failure;
	}

	const gatewayMessage = text(error.message);
	const key = typeof code === 'string' ? code : status === 401 ? 'unauthorized' : undefined;

	if (key === 'consent_required') {
		const parts = [
			REASONS[String(error.reason)] ?? `Reason: ${String(error.reason ?? 'unknown')}.`,
		];
		if (error.detail === 'template_unknown')
			parts.push('The template is not in the catalog yet, so it was treated as marketing.');
		parts.push('Register the opt-in in Zynia or with POST /v1/contacts/consent.');
		return {
			message: 'The recipient has not consented to this template',
			description: parts.join(' '),
		};
	}

	if (key === 'rate_limited') {
		const wait = text(headers['retry-after']);
		const advice = `${wait ? `Try again in ${wait} seconds` : 'Try again shortly'}, or turn on Retry On Fail with an Idempotency Key.`;
		return {
			message: 'Rate limit reached',
			description: gatewayMessage ? `${gatewayMessage} ${advice}` : advice,
		};
	}

	if (key === 'meta_rate_limited') {
		const wait = text(headers['retry-after']);
		const parts = [
			gatewayMessage,
			`${wait ? `Try again in ${wait} seconds` : 'Try again later'}, but Retry On Fail will not outlast it, because Meta's block lasts up to an hour.`,
		].filter(Boolean);
		return {
			message: "Meta's call limit for this WhatsApp Business Account is reached",
			description: parts.join(' '),
		};
	}

	const known = key ? KNOWN[key] : undefined;
	if (known) {
		const description = known.description ?? gatewayMessage;
		return description ? { message: known.message, description } : { message: known.message };
	}

	const failure: Failure = {
		message: `Zynia API error (HTTP ${status}${typeof code === 'string' ? `, ${code}` : ''})`,
	};
	if (gatewayMessage) failure.description = gatewayMessage;
	return failure;
}
