import { describe, expect, test } from 'bun:test';
import { PULSES_PER_SECOND, PulseDrive } from './pulseDrive.js';

const PERIOD = 1000 / PULSES_PER_SECOND;

describe('the pulse drive', () => {
	test('shows during a trip only', () => {
		const drive = new PulseDrive();
		expect(drive.group.visible).toBe(false);
		drive.update(1000, true);
		expect(drive.group.visible).toBe(true);
		drive.update(1000, false);
		expect(drive.group.visible).toBe(false);
	});

	test('flashes at the steady rhythm: biggest at the start of each period, back to small before the next', () => {
		const drive = new PulseDrive();
		const sizeAt = (now: number) => {
			drive.update(now, true);
			return drive.flash.scale.x;
		};
		for (const start of [10 * PERIOD, 11 * PERIOD, 40_000 * PERIOD]) {
			expect(sizeAt(start)).toBeGreaterThan(sizeAt(start + PERIOD / 4) * 1.3);
			expect(sizeAt(start + PERIOD * 0.99)).toBeLessThan(sizeAt(start + PERIOD / 4) * 1.1);
		}
	});
});
