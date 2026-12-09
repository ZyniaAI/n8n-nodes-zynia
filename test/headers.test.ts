import { describe, expect, it } from 'vitest';
import { deliveryMeta, sendMeta } from '../nodes/Zynia/lib/headers';

describe('deliveryMeta', () => {
	it('reads the X-Zynia-* headers (Node lowercases them)', () => {
		expect(
			deliveryMeta({
				'x-zynia-event-id': 'evt_1',
				'x-zynia-event-field': 'messages',
				'x-zynia-delivery-id': 'dlv_1',
				'x-zynia-attempt': '2',
			}),
		).toEqual({ event_id: 'evt_1', event_field: 'messages', delivery_id: 'dlv_1', attempt: 2 });
	});

	it('takes the first value of a header that arrives as an array', () => {
		expect(
			deliveryMeta({
				'x-zynia-event-id': ['evt_1', 'evt_2'],
				'x-zynia-attempt': ['3'],
				'x-zynia-delivery-id': [],
				'x-zynia-event-field': [1],
			}),
		).toEqual({ event_id: 'evt_1', event_field: null, delivery_id: null, attempt: 3 });
	});

	it('uses null for what is missing or malformed', () => {
		expect(deliveryMeta({ 'x-zynia-attempt': 'two' })).toEqual({
			event_id: null,
			event_field: null,
			delivery_id: null,
			attempt: null,
		});
	});
});

describe('sendMeta', () => {
	it('reads the gateway headers of a send', () => {
		expect(
			sendMeta({
				'idempotent-replayed': 'true',
				'zynia-readiness-missing': 'business_verification, display_name',
			}),
		).toEqual({
			idempotent_replayed: true,
			readiness_missing: ['business_verification', 'display_name'],
		});
	});

	it('does not report a replay when idempotent-replayed is not "true"', () => {
		expect(sendMeta({ 'idempotent-replayed': 'false' })).toBeUndefined();
		expect(
			sendMeta({ 'idempotent-replayed': 'false', 'zynia-readiness-missing': 'display_name' }),
		).toEqual({ readiness_missing: ['display_name'] });
	});

	it('is undefined when there is nothing to say', () => {
		expect(sendMeta({ 'content-type': 'application/json' })).toBeUndefined();
	});
});
