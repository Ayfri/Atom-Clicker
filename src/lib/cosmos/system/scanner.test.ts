import { describe, expect, test } from 'bun:test';
import { type LineSegments, type Mesh, PerspectiveCamera, Scene, type WebGPURenderer } from 'three/webgpu';
import { STARS_BY_ID } from '#data/stars.js';
import { bearingAt, generateSystem } from '#data/systems.js';
import type { GalaxyScan } from '#lib/types/game.js';
import { BakeQueue } from './bakeQueue.js';
import { Scanner } from './scanner.js';
import { SystemBodies } from './systemBodies.js';

const system = generateSystem(STARS_BY_ID.tau_ceti);
const renderer = { readRenderTargetPixelsAsync: async () => {}, render: () => {}, setRenderTarget: () => {} } as unknown as WebGPURenderer;
const START = Date.UTC(2026, 10, 24, 9, 30);
const camera = new PerspectiveCamera(50, 1, 0.05, 1e5);
camera.position.set(0, 100, 100);

const built = (scan: Partial<GalaxyScan> = {}) => {
	const bodies = new SystemBodies(new Scene(), system, new BakeQueue(renderer, system.bodies), 5, [], []);
	bodies.place(0);
	const found: GalaxyScan = { beams: [], detected: [], located: [], starts: [START, null], ...scan };
	return { bodies, scanner: new Scanner(system, bodies, found) };
};

/** The scanner's meshes in `group` order: two beams, the streaks, a silhouette per body, then the pings. */
const parts = (scanner: Scanner) => {
	const [first, second, streaks, ...rest] = scanner.group.children;
	return { beams: [first, second] as Mesh[], silhouettes: rest.slice(0, system.bodies.length) as Mesh[], streaks: streaks as LineSegments };
};

describe('Scanner', () => {
	test('a beam shows only while its pass is in the turning list, and a finished system draws nothing', () => {
		const { scanner } = built({ beams: [START] });
		scanner.update(START + 1000, 0.016, camera, 600, false);
		expect(parts(scanner).beams.map(({ visible }) => visible)).toEqual([true, false]);
		scanner.set({ beams: [], detected: [], located: [], starts: [START, null] });
		scanner.update(START + 2000, 0.016, camera, 600, false);
		const { beams, silhouettes, streaks } = parts(scanner);
		expect(beams.some(({ visible }) => visible)).toBe(false);
		expect(silhouettes.some(({ visible }) => visible)).toBe(false);
		expect(streaks.geometry.drawRange.count).toBe(0);
	});

	test('a detected body gets a streak along its bearing and no silhouette, a located one a silhouette on its place', () => {
		const [detected, located] = system.bodies.filter(({ index, kind }) => kind === 'planet' && index !== system.colony).map(({ index }) => index);
		const { bodies, scanner } = built({ detected: [detected], located: [located] });
		scanner.update(START + 1000, 1, camera, 600, false);
		const { silhouettes, streaks } = parts(scanner);
		expect(streaks.geometry.drawRange.count).toBe(2);
		const end = streaks.geometry.getAttribute('position');
		const bearing = bearingAt(system, detected, START);
		expect(Math.atan2(-end.getZ(1), end.getX(1))).toBeCloseTo(bearing > Math.PI ? bearing - 2 * Math.PI : bearing, 6);
		expect(silhouettes[detected].visible).toBe(false);
		expect(silhouettes[located].visible).toBe(true);
		expect(silhouettes[located].position.distanceTo(bodies.positionOf(located))).toBeLessThan(1e-9);
	});

	test('a located body is labelled on its place and a detected one on its bearing, before any frame ran', () => {
		const [detected, located] = system.bodies.filter(({ index, kind }) => kind === 'planet' && index !== system.colony).map(({ index }) => index);
		const { bodies, scanner } = built({ detected: [detected], located: [located] });
		expect(bodies.positionOf(located).length()).toBeGreaterThan(0);
		expect(scanner.anchorOf(located)).toBe(bodies.positionOf(located));
		const anchor = scanner.anchorOf(detected);
		const bearing = bearingAt(system, detected, START);
		expect(anchor.y).toBe(0);
		expect(anchor.length()).toBeGreaterThan(0);
		expect(Math.hypot(anchor.x / anchor.length() - Math.cos(bearing), anchor.z / anchor.length() + Math.sin(bearing))).toBeLessThan(1e-9);
	});

	test('a silhouette fades out once its body is surveyed, then hides', () => {
		const located = system.bodies.find(({ index, kind }) => kind === 'planet' && index !== system.colony)!.index;
		const { scanner } = built({ located: [located] });
		scanner.update(START, 1, camera, 600, false);
		scanner.set({ beams: [], detected: [], located: [], starts: [START, null] });
		scanner.update(START, 0.5, camera, 600, false);
		expect(parts(scanner).silhouettes[located].visible).toBe(true);
		scanner.update(START, 1, camera, 600, false);
		expect(parts(scanner).silhouettes[located].visible).toBe(false);
	});
});
