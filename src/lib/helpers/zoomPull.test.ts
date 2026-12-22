import { describe, expect, it } from 'bun:test';
import { ZoomPull } from './zoomPull.js';

describe('ZoomPull', () => {
	it('fires on the add that crosses the threshold, then starts over', () => {
		const pull = new ZoomPull(0.4, 600);
		expect(pull.add(0.15, 0)).toBe(false);
		expect(pull.add(0.15, 100)).toBe(false);
		expect(pull.add(0.15, 200)).toBe(true);
		expect(pull.add(0.3, 300)).toBe(false);
		expect(pull.add(0.15, 400)).toBe(true);
	});

	it('starts over on a zoom that is not past the limit', () => {
		const pull = new ZoomPull(0.4, 600);
		pull.add(0.3, 0);
		expect(pull.add(0, 100)).toBe(false);
		expect(pull.add(0.3, 200)).toBe(false);
		expect(pull.add(-1, 300)).toBe(false);
		expect(pull.add(0.3, 400)).toBe(false);
	});

	it('starts over after a pause longer than resetMs', () => {
		const pull = new ZoomPull(0.4, 600);
		pull.add(0.3, 0);
		expect(pull.add(0.3, 600)).toBe(true);
		pull.add(0.3, 1000);
		expect(pull.add(0.3, 1601)).toBe(false);
	});

	it('starts over on reset', () => {
		const pull = new ZoomPull(0.4, 600);
		pull.add(0.3, 0);
		pull.reset();
		expect(pull.add(0.3, 100)).toBe(false);
	});
});
