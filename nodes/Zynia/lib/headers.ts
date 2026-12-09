type Headers = Record<string, unknown>;

const one = (headers: Headers, name: string): string | null => {
	const value = headers[name];
	if (typeof value === 'string') return value;
	if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
	return null;
};

/** What the trigger adds to each event as `_zynia`, from the delivery headers. */
export function deliveryMeta(headers: Headers) {
	const attempt = one(headers, 'x-zynia-attempt');
	return {
		event_id: one(headers, 'x-zynia-event-id'),
		event_field: one(headers, 'x-zynia-event-field'),
		delivery_id: one(headers, 'x-zynia-delivery-id'),
		attempt: attempt !== null && /^\d+$/.test(attempt) ? Number(attempt) : null,
	};
}

/** The gateway's own headers on a send answer, or undefined when there are none. */
export function sendMeta(headers: Headers) {
	const meta: { idempotent_replayed?: true; readiness_missing?: string[] } = {};
	if (one(headers, 'idempotent-replayed') === 'true') meta.idempotent_replayed = true;
	const missing = one(headers, 'zynia-readiness-missing');
	if (missing)
		meta.readiness_missing = missing
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);
	return Object.keys(meta).length ? meta : undefined;
}
