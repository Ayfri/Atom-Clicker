import { describe, expect, test } from 'bun:test';
import { type Mesh, PerspectiveCamera, Scene, Vector3, type WebGPURenderer } from 'three/webgpu';
import { STARS_BY_ID } from '#data/stars.js';
import { firstCrossing, nextCrossing } from '#data/starship.js';
import { generateSystem } from '#data/systems.js';
import { SCENE_PACE, sceneTime } from '#helpers/kepler.js';
import type { GalaxyScan } from '#lib/types/game.js';
import { BakeQueue } from './bakeQueue.js';
import { Scanner } from './scanner.js';
import { type Extent, extentAt } from './scanTracks.js';
import { parkingSpot, type RouteClock } from './shipRoute.js';
import { SystemBodies } from './systemBodies.js';

const system = generateSystem(STARS_BY_ID.tau_ceti);
const renderer = { compileAsync: async () => {}, render: () => {}, setRenderTarget: () => {} } as unknown as WebGPURenderer;
const START = Date.UTC(2026, 10, 24, 9, 30);
const camera = new PerspectiveCamera(50, 1, 0.05, 1e5);
camera.position.set(0, 100, 100);

const at = (now: number, dt = 0.016): RouteClock => ({ dt, now, rate: SCENE_PACE, scene: sceneTime(now, SCENE_PACE) });

const built = (scan: Partial<GalaxyScan> = {}) => {
	const bodies = new SystemBodies(new Scene(), system, new BakeQueue(renderer, system.bodies), 5, [], []);
	bodies.place(0);
	const found: GalaxyScan = { beams: [], detected: [], located: [], starts: [START, null], ...scan };
	return { bodies, scanner: new Scanner(system, bodies, found, 0.5, at(START)) };
};

/** The scanner's meshes in `group` order: a beam per pass, the tracks, a silhouette per body, then the pings. */
const parts = (scanner: Scanner) => {
	const [first, second, tracks, ...rest] = scanner.group.children;
	return { beams: [first, second] as Mesh[], silhouettes: rest.slice(0, system.bodies.length) as Mesh[], tracks: tracks as Mesh };
};

const planets = system.bodies.filter(({ index, kind }) => kind === 'planet' && index !== system.colony).map(({ index }) => index);

describe('Scanner', () => {
	test('a beam shows only while its pass is in the turning list, and a finished system draws nothing', () => {
		const { scanner } = built({ beams: [START] });
		scanner.update(at(START + 1000), camera, 600, false, null);
		expect(parts(scanner).beams.map(({ visible }) => visible)).toEqual([true, false]);
		scanner.set({ beams: [], detected: [], located: [], starts: [START, null] });
		scanner.update(at(START + 2000), camera, 600, false, null);
		const { beams, silhouettes, tracks } = parts(scanner);
		expect(beams.some(({ visible }) => visible)).toBe(false);
		expect(silhouettes.some(({ visible }) => visible)).toBe(false);
		expect(tracks.geometry.drawRange.count).toBe(0);
	});

	test('a beam reaches past the farthest planet its pass hears, and far less than the whole system', () => {
		const { bodies, scanner } = built();
		const [pass] = parts(scanner).beams;
		const positions = pass.geometry.getAttribute('position');
		let radius = 0;
		for (let i = 0; i < positions.count; i++) radius = Math.max(radius, Math.hypot(positions.getX(i), positions.getY(i), positions.getZ(i)));
		const farthest = Math.max(...planets.map(index => bodies.looks[index].distance * (1 + (bodies.looks[index].eccentricity ?? 0))));
		expect(radius).toBeGreaterThan(farthest);
		expect(radius).toBeLessThan(bodies.reach);
	});

	test('pass 1 leaves the dish of the ship parked by the colony world, or the world once the ship is gone, pass 2 the world, and both follow it as it orbits', () => {
		const { bodies, scanner } = built({ beams: [START, START], starts: [START, START] });
		const { beams } = parts(scanner);
		for (const time of [0, 90]) {
			bodies.place(time);
			scanner.update(at(START), camera, 600, false, null);
			expect(beams[0].position.distanceTo(bodies.positionOf(system.colony))).toBeLessThan(1e-9);
			expect(beams[1].position.distanceTo(bodies.positionOf(system.colony))).toBeLessThan(1e-9);
		}
		const dish = parkingSpot(bodies.positionOf(system.colony), bodies.radiusOf(system.colony), new Vector3()).add(new Vector3(0, 0.3, 0));
		scanner.update(at(START), camera, 600, false, dish);
		expect(beams[0].position.distanceTo(dish)).toBeLessThan(1e-9);
	});

	test('a detected body gets a track from its pass origin toward where it will be located and no silhouette, a located one a silhouette on its place', () => {
		const [detected, located] = planets;
		const { bodies, scanner } = built({ detected: [detected], located: [located] });
		scanner.update(at(firstCrossing(system, detected, START)), camera, 600, false, null);
		const { beams, silhouettes, tracks } = parts(scanner);
		expect(tracks.geometry.drawRange.count).toBe(6);
		const ends = tracks.geometry.getAttribute('position');
		const middle = (a: number, b: number) => new Vector3(ends.getX(a) + ends.getX(b), ends.getY(a) + ends.getY(b), ends.getZ(a) + ends.getZ(b)).multiplyScalar(0.5);
		const along = middle(2, 3).sub(middle(0, 1)).normalize();
		const toSpot = scanner.anchorOf(detected).clone().sub(beams[0].position).normalize();
		expect(along.distanceTo(toSpot)).toBeLessThan(1e-6);
		expect(silhouettes[detected].visible).toBe(false);
		expect(silhouettes[located].visible).toBe(true);
		expect(silhouettes[located].position.distanceTo(bodies.positionOf(located))).toBeLessThan(1e-9);
	});

	test('a located body is labelled on its place and a detected one on where it will be located, before any frame ran', () => {
		const [detected, located] = planets;
		const { bodies, scanner } = built({ detected: [detected], located: [located] });
		expect(bodies.positionOf(located).length()).toBeGreaterThan(0);
		expect(scanner.anchorOf(located)).toBe(bodies.positionOf(located));
		const due = at(nextCrossing(system, detected, START));
		expect(scanner.anchorOf(detected).distanceTo(bodies.positionAt(detected, due.scene, new Vector3()))).toBeLessThan(1e-6);
	});

	test('a detected label stays on the spot its body is located at, from detection to location', () => {
		const [detected] = planets;
		const { bodies, scanner } = built({ detected: [detected] });
		const due = nextCrossing(system, detected, START);
		const spot = bodies.positionAt(detected, at(due).scene, new Vector3());
		for (const now of [firstCrossing(system, detected, START), due - 1]) {
			scanner.update(at(now), camera, 600, false, null);
			expect(scanner.anchorOf(detected).distanceTo(spot)).toBeLessThan(1e-6);
		}
	});

	test('a silhouette fades out once its body is surveyed, then hides', () => {
		const located = planets[0];
		const { scanner } = built({ located: [located] });
		scanner.update(at(START, 1), camera, 600, false, null);
		scanner.set({ beams: [], detected: [], located: [], starts: [START, null] });
		scanner.update(at(START, 0.5), camera, 600, false, null);
		expect(parts(scanner).silhouettes[located].visible).toBe(true);
		scanner.update(at(START, 1), camera, 600, false, null);
		expect(parts(scanner).silhouettes[located].visible).toBe(false);
	});
});

describe('extentAt', () => {
	const extent = (progress: number, target: number): Extent => extentAt({ from: 0, to: 0 }, progress, 100, target);

	test('spans the whole range at detection and is a point on the true distance at location', () => {
		expect(extent(0, 62)).toEqual({ from: 12, to: 100 });
		const last = extent(1, 62);
		expect(last.from).toBeCloseTo(62, 9);
		expect(last.to).toBeCloseTo(62, 9);
	});

	test('shortens from both ends in between, always holding the true distance', () => {
		for (const target of [15, 62, 99]) {
			let [from, to] = [12, 100];
			for (let progress = 0.05; progress <= 1; progress += 0.05) {
				const next = extent(progress, target);
				expect(next.from).toBeGreaterThanOrEqual(from - 1e-9);
				expect(next.to).toBeLessThanOrEqual(to + 1e-9);
				expect(next.from).toBeLessThanOrEqual(target + 1e-9);
				expect(next.to).toBeGreaterThanOrEqual(target - 1e-9);
				[from, to] = [next.from, next.to];
			}
		}
	});
});
