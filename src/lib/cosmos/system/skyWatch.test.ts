import { describe, expect, test } from 'bun:test';
import { Scene, Vector3, type WebGPURenderer } from 'three/webgpu';
import { STARS_BY_ID } from '#data/stars.js';
import { generateSystem } from '#data/systems.js';
import { MIN_ELONGATION } from '../eyepiece.js';
import { BakeQueue } from './bakeQueue.js';
import { SkyWatch } from './skyWatch.js';
import { SystemBodies } from './systemBodies.js';

const renderer = { readRenderTargetPixelsAsync: async () => {}, render: () => {}, setRenderTarget: () => {} } as unknown as WebGPURenderer;

/** Directions all over the sphere, golden-angle spaced. */
const directions = Array.from({ length: 60 }, (_, i) => {
	const y = 1 - (2 * (i + 0.5)) / 60;
	const turn = i * Math.PI * (3 - Math.sqrt(5));
	return new Vector3(Math.cos(turn) * Math.sqrt(1 - y * y), y, Math.sin(turn) * Math.sqrt(1 - y * y));
});

describe('clearAt', () => {
	for (const id of ['tau_ceti', 'sirius', 'epsilon_indi']) {
		test(`${id}: whatever direction the Sun is in, it is neither behind the colony's star nor behind the colony world at the time it waits for`, () => {
			const system = generateSystem(STARS_BY_ID[id]);
			const bodies = new SystemBodies(new Scene(), system, new BakeQueue(renderer, system.bodies), 5, [], []);
			const { colony, looks, world } = bodies;
			const spot = new Vector3();
			let waited = 0;
			for (const sun of directions) {
				const watch = new SkyWatch(bodies, sun);
				const time = watch.clearAt(0);
				expect(time).toBeGreaterThanOrEqual(0);
				if (time > 0) waited++;
				bodies.place(time);
				watch.spot(spot);
				const toWorld = world.group.position.clone().sub(spot);
				expect(sun.angleTo(spot.clone().negate())).toBeGreaterThanOrEqual(MIN_ELONGATION - 1e-9);
				expect(sun.angleTo(toWorld)).toBeGreaterThan(Math.asin(looks[colony].radius / toWorld.length()));
			}
			/** Some Sun directions are not clear at the start: the test would pass for nothing if the wait was never needed. */
			expect(waited).toBeGreaterThan(0);
		});
	}

	test('leaves the clock and the bodies where they were', () => {
		const system = generateSystem(STARS_BY_ID.tau_ceti);
		const bodies = new SystemBodies(new Scene(), system, new BakeQueue(renderer, system.bodies), 5, [], []);
		bodies.place(123);
		const before = bodies.world.group.position.clone();
		new SkyWatch(bodies, directions[0]).clearAt(123);
		expect(bodies.world.group.position.distanceTo(before)).toBe(0);
	});
});
