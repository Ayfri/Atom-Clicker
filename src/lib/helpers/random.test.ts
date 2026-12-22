import { describe, expect, it } from 'bun:test';
import { fnv1a } from './random.js';

describe('fnv1a', () => {
	it('matches the reference 32-bit FNV-1a vectors', () => {
		expect(fnv1a('')).toBe(0x811c9dc5);
		expect(fnv1a('a')).toBe(0xe40c292c);
		expect(fnv1a('foobar')).toBe(0xbf9cf968);
	});
});
