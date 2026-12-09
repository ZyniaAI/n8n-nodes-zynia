import { describe, expect, it } from 'vitest';
import { EVENT_TYPES, eventOptions, sameSet } from '../nodes/Zynia/lib/events';

describe('event catalog', () => {
	it('has the 28 types of the gateway, Meta first, no repeats', () => {
		expect(EVENT_TYPES).toHaveLength(28);
		expect(new Set(EVENT_TYPES).size).toBe(28);
		expect(EVENT_TYPES[0]).toBe('messages');
		expect(EVENT_TYPES).toContain('contact.opted_in');
	});

	it('gives every type a name and a description', () => {
		expect(eventOptions.map((o) => o.value)).toEqual([...EVENT_TYPES]);
		for (const o of eventOptions) {
			expect(o.name.length).toBeGreaterThan(3);
			expect(o.description.length).toBeGreaterThan(10);
		}
	});
});

describe('sameSet', () => {
	it('ignores order, not content', () => {
		expect(sameSet(['a', 'b'], ['b', 'a'])).toBe(true);
		expect(sameSet(['a'], ['a', 'b'])).toBe(false);
		expect(sameSet(['a', 'a'], ['a', 'b'])).toBe(false);
	});
});
