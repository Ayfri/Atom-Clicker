import { describe, expect, test } from 'bun:test';
import { Vector3 } from 'three/webgpu';
import { beamSpread } from './scanBeam.js';

const RADIUS = 1000;
/** Units per px at distance 1 of an 860 px tall view, 50° high. */
const PIXEL = (2 * Math.tan((25 * Math.PI) / 180)) / 860;
const ORIGIN = new Vector3(30, 0, -20);

describe('beamSpread', () => {
	test('the beam never looks taller than 100 px, wherever the camera is', () => {
		for (const camera of [new Vector3(40, 5, -10), new Vector3(900, 60, 50), new Vector3(1100, 20, -20), new Vector3(0, 2500, 0), new Vector3(-600, 200, 700)])
			for (let angle = 0; angle < 2 * Math.PI; angle += 0.1) {
				const spread = beamSpread(ORIGIN, angle, RADIUS, camera, PIXEL);
				for (let range = 5; range <= RADIUS; range += 5) {
					const at = new Vector3(Math.cos(angle), 0, -Math.sin(angle)).multiplyScalar(range).add(ORIGIN);
					expect((spread * range) / (at.distanceTo(camera) * PIXEL)).toBeLessThan(100 + 1e-6);
				}
			}
	});

	test('it opens fully from far away', () => {
		expect(beamSpread(ORIGIN, 0, RADIUS, new Vector3(0, 2500, 0), PIXEL)).toBe(0.125);
	});
});
