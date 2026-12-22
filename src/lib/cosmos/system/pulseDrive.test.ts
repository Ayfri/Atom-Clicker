import { describe, expect, test } from 'bun:test';
import { Group } from 'three/webgpu';
import { PULSES_PER_SECOND, PUMP_TRAVEL, PulseDrive } from './pulseDrive.js';

const PERIOD = 1000 / PULSES_PER_SECOND;

const build = () => {
	const plate = new Group();
	const pulse = { slide: { value: 0 } };
	const ship = { group: new Group(), parts: { plate: { group: plate }, pulse } };
	return { drive: new PulseDrive(ship), plate, pulse, ship };
};

/** Runs 60 Hz frames from `from` to `to` ms and returns the plate's offset, the absorbers' slide and the glow's size of each. */
const run = ({ drive, plate, pulse }: ReturnType<typeof build>, from: number, to: number, firing: boolean) => {
	const frames: { offset: number; size: number; slide: number }[] = [];
	for (let now = from; now < to; now += 1000 / 60) {
		drive.update(now, firing);
		frames.push({ offset: plate.position.x, size: drive.glow.scale.x, slide: pulse.slide.value });
	}
	return frames;
};

describe('the pulse drive', () => {
	test('hangs on the ship, shows during a trip only and leaves the plate and the absorbers at rest when parked', () => {
		const rig = build();
		rig.drive.update(1000, false);
		expect(rig.ship.group.children).toContain(rig.drive.group);
		expect(rig.drive.group.visible).toBe(false);
		run(rig, 1000, 3000, true);
		expect(rig.drive.group.visible).toBe(true);
		run(rig, 3000, 8000, false);
		expect(rig.drive.group.visible).toBe(false);
		expect(rig.plate.position.x).toBe(0);
		expect(rig.pulse.slide.value).toBe(0);
	});

	test('the absorbers shorten exactly as far as the plate is driven in, every frame, so the plate never goes through them', () => {
		const rig = build();
		for (const { offset, slide } of [...run(rig, 0, 4000, true), ...run(rig, 4000, 6000, false)]) expect(slide).toBe(offset);
	});

	test('the plate is driven toward the hull and no further than its travel, quickly, then eases back slowly', () => {
		const frames = run(build(), 0, 10_000, true).slice(-Math.round(PERIOD / (1000 / 60)) * 2);
		const offsets = frames.map(({ offset }) => offset);
		expect(Math.min(...offsets)).toBeGreaterThanOrEqual(0);
		expect(Math.max(...offsets)).toBeLessThanOrEqual(PUMP_TRAVEL + 1e-9);
		expect(Math.max(...offsets)).toBeGreaterThan(PUMP_TRAVEL * 0.95);
		/** Within a period, the frames spent going in are far fewer than the ones spent coming back. */
		let going = 0;
		let coming = 0;
		offsets.forEach((offset, i) => {
			if (i === 0) return;
			if (offset > offsets[i - 1]) going++;
			else if (offset < offsets[i - 1]) coming++;
		});
		expect(coming).toBeGreaterThan(going * 3);
	});

	test('the glow follows the stroke: biggest with the plate driven in, small before the next pulse, and never a jump between frames', () => {
		const frames = run(build(), 0, 10_000, true).slice(-60);
		const sizes = frames.map(({ size }) => size);
		const top = Math.max(...sizes);
		expect(frames[sizes.indexOf(top)].offset).toBeGreaterThan(PUMP_TRAVEL * 0.9);
		expect(Math.min(...sizes)).toBeLessThan(top * 0.7);
		for (let i = 1; i < sizes.length; i++) expect(Math.abs(sizes[i] - sizes[i - 1])).toBeLessThan((top - Math.min(...sizes)) * 0.5);
	});

	test('the stroke fades in and out around a trip, so the plate never snaps', () => {
		const rig = build();
		for (const frames of [run(rig, 0, 1000, true), run(rig, 1000, 3000, false)]) {
			const offsets = frames.map(({ offset }) => offset);
			for (let i = 1; i < offsets.length; i++) expect(Math.abs(offsets[i] - offsets[i - 1])).toBeLessThan(PUMP_TRAVEL * 0.35);
		}
	});
});
