import { describe, expect, test } from 'bun:test';
import { Color, PerspectiveCamera, Scene, Vector3, type WebGPURenderer } from 'three/webgpu';
import { NEARBY_STARS, type NearbyStar, STARS_BY_ID } from '#data/stars.js';
import { orbitOf } from '#data/systemLayout.js';
import { generateSystem } from '#data/systems.js';
import { orbitPoint } from '#helpers/kepler.js';
import { SKY_DISTANCE } from '../space.js';
import { BakeQueue } from './bakeQueue.js';
import { Companion, companionLook } from './companion.js';
import { extentOf, starLook } from './looks.js';
import { SystemBodies } from './systemBodies.js';

const renderer = { readRenderTargetPixelsAsync: async () => {}, render: () => {}, setRenderTarget: () => {} } as unknown as WebGPURenderer;
const binary = (id: string, radius: number, mass: number, temperature: number): NearbyStar => ({ ...STARS_BY_ID.tau_ceti, id, kind: 'binary', mass, planets: [], radius, temperature });
const BINARIES = [
	...NEARBY_STARS.filter(star => star.kind === 'binary'),
	binary('test_binary_red_dwarf', 0.3, 0.3, 3300),
	binary('test_binary_giant', 20, 1.5, 4500),
	binary('test_binary_hot', 2, 2.2, 9500),
];
const blueOverRed = (tint: string) => {
	const { b, r } = new Color(tint);
	return b / r;
};

describe.each(BINARIES.map(star => [star.id, star] as const))('companion of %s', (_, star) => {
	const system = generateSystem(star);
	const look = companionLook(system);
	const primary = starLook(system);

	test('is drawn from the star alone', () => {
		expect(companionLook(structuredClone(system))).toEqual(look);
	});

	test('is smaller and cooler than the primary', () => {
		expect(look.radius).toBeGreaterThan(0);
		expect(look.radius).toBeLessThan(primary.radius);
		expect(blueOverRed(look.tint)).toBeLessThanOrEqual(blueOverRed(primary.tint));
	});

	test('orbits outside every orbit of the system, slower than all of them', () => {
		const extent = extentOf(system);
		expect(look.orbit.distance - look.radius).toBeGreaterThan(extent);
		expect(Number.isFinite(look.orbit.period)).toBe(true);
		for (const body of system.bodies.filter(other => other.parent === null)) expect(look.orbit.period, body.name).toBeGreaterThan(orbitOf(system, body).period);
		const point = new Vector3();
		for (let turn = 0; turn < 1; turn += 0.05) expect(orbitPoint(look.orbit, turn * 2 * Math.PI, point).length()).toBeCloseTo(look.orbit.distance, 6);
	});

	test('stays inside the far plane from the farthest the camera gets, zoomed out on a body or following a trip', () => {
		const bodies = new SystemBodies(new Scene(), system, new BakeQueue(renderer, system.bodies), primary.radius, [], []);
		const extent = extentOf(system);
		const farthest = Math.max(2 * extent + bodies.reach, extent + 2 * bodies.reach);
		expect(farthest + look.orbit.distance + 4 * look.radius).toBeLessThan(bodies.far);
		expect(bodies.far - SKY_DISTANCE).toBeGreaterThan(farthest + look.orbit.distance);
	});

	test('keeps a few pixels on screen when far, its true size up close', () => {
		const companion = new Companion(system);
		const camera = new PerspectiveCamera(50, 1, 0.05, 1e9);
		companion.place(0, camera, 900);
		const far = companion.sprite.scale.x;
		camera.position.copy(companion.sprite.position).multiplyScalar(1.0001);
		companion.place(0, camera, 900);
		expect(companion.sprite.scale.x).toBeCloseTo(8 * look.radius, 6);
		expect(far).toBeGreaterThanOrEqual(8 * look.radius);
	});
});
