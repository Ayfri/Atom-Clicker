import { beforeEach, describe, expect, test } from 'bun:test';
import { PerspectiveCamera, Scene, Vector3, type WebGPURenderer } from 'three/webgpu';
import { STARS_BY_ID } from '#data/stars.js';
import { beamAngle, firstCrossing, SWEEP_MS } from '#data/starship.js';
import { bearingAt, generateSystem } from '#data/systems.js';
import { sceneTime } from '#helpers/kepler.js';
import { OrbitLine } from '../orbits.js';
import { PICK_RADIUS } from '../picking.js';
import { BakeQueue } from './bakeQueue.js';
import { OVERVIEW_FOV, SystemBodies } from './systemBodies.js';

const system = generateSystem(STARS_BY_ID.tau_ceti);
const renderer = { readRenderTargetPixelsAsync: async () => {}, render: () => {}, setRenderTarget: () => {} } as unknown as WebGPURenderer;
const rect = { height: 600, left: 0, top: 0, width: 800 };
const SIGNAL = system.bodies.findIndex(({ index, kind }) => index !== system.colony && kind === 'planet');

let bodies: SystemBodies;
let camera: PerspectiveCamera;

/** Client px of a point in the view. */
const screenOf = (point: Vector3) => {
	const projected = point.clone().project(camera);
	return { x: ((projected.x + 1) / 2) * rect.width, y: ((1 - projected.y) / 2) * rect.height };
};

beforeEach(() => {
	bodies = new SystemBodies(new Scene(), system, new BakeQueue(renderer, system.bodies), 5, [SIGNAL], []);
	/** A quarter of the signal's orbit on, where it is well clear of the star on the screen. */
	bodies.place(bodies.looks[SIGNAL].period / 4);
	camera =new PerspectiveCamera(50, rect.width / rect.height, 0.05, bodies.far);
	camera.position.copy(bodies.overviewPosition());
	camera.lookAt(0, 0, 0);
	camera.updateMatrixWorld();
	bodies.placeSignals(camera, rect.height, false);
});

describe('pick', () => {
	test('a signal is picked on its dot and within the pick radius around it, not past it', () => {
		const { x, y } = screenOf(bodies.positionOf(SIGNAL));
		expect(bodies.signalSprites[SIGNAL].visible).toBe(true);
		expect(bodies.pick(camera, rect, x, y)).toBe(SIGNAL);
		expect(bodies.pick(camera, rect, x + PICK_RADIUS - 1, y)).toBe(SIGNAL);
		expect(bodies.pick(camera, rect, x, y - (PICK_RADIUS - 1))).toBe(SIGNAL);
		expect(bodies.pick(camera, rect, x + PICK_RADIUS + 7, y)).not.toBe(SIGNAL);
	});

	test('a body with no signal and no survey is not picked', () => {
		const other = system.bodies.findIndex(({ index, kind }) => index !== SIGNAL && index !== system.colony && kind === 'planet');
		const { x, y } = screenOf(bodies.positionOf(other));
		expect(bodies.pick(camera, rect, x, y)).not.toBe(other);
	});
});

describe('positionAt and centerOf', () => {
	const withMoons = Object.values(STARS_BY_ID)
		.map(star => generateSystem(star))
		.find(({ bodies: all }) => all.some(({ parent }) => parent !== null))!;

	test('positionAt gives where place puts every body at that time, a moon on its planet included', () => {
		const moons = new SystemBodies(new Scene(), withMoons, new BakeQueue(renderer, withMoons.bodies), 5, [], []);
		for (const time of [0, 37.5, 1234.5]) {
			moons.place(time);
			for (const { index } of withMoons.bodies) expect(moons.positionAt(index, time, new Vector3()).distanceTo(moons.positionOf(index))).toBeLessThan(1e-9);
		}
	});

	test('a scene built later finds the bodies further along their orbits by the wall time that passed, whatever it was built at', () => {
		const moon = withMoons.bodies.find(({ parent }) => parent !== null)!;
		const planet = moon.parent!;
		const at = (wall: number) => {
			const built = new SystemBodies(new Scene(), withMoons, new BakeQueue(renderer, withMoons.bodies), 5, [], []);
			built.place(sceneTime(wall, 1));
			return built.positionOf(moon.index).clone().sub(built.positionOf(planet));
		};
		const first = Date.UTC(2026, 10, 24, 9, 30);
		/** A whole number of periods and a quarter more: the moon is a quarter of its circular orbit on. */
		const later = first + new SystemBodies(new Scene(), withMoons, new BakeQueue(renderer, withMoons.bodies), 5, [], []).looks[moon.index].period * 3.25 * 1000;
		expect(at(first).angleTo(at(later))).toBeCloseTo(Math.PI / 2, 5);
		expect(at(first).angleTo(at(first))).toBeCloseTo(0, 5);
	});

	test('a trip circles the planet its two bodies share, the star otherwise', () => {
		const moons = new SystemBodies(new Scene(), withMoons, new BakeQueue(renderer, withMoons.bodies), 5, [], []);
		const moon = withMoons.bodies.find(({ parent }) => parent !== null)!;
		const planet = moon.parent!;
		const other = withMoons.bodies.find(({ index, kind }) => kind === 'planet' && index !== planet)!;
		expect(moons.centerOf(planet, moon.index)).toBe(planet);
		expect(moons.centerOf(moon.index, planet)).toBe(planet);
		expect(moons.centerOf(planet, other.index)).toBeNull();
		expect(moons.centerOf(moon.index, other.index)).toBeNull();
	});
});

describe('bearingAt', () => {
	test('is the angle the scene places each body at, a moon on its giant, and the beam is there when the sweep says', () => {
		const flat = new Vector3();
		for (const wall of [Date.UTC(2026, 10, 24, 9, 30), Date.UTC(2026, 11, 14, 22, 5, 17)]) {
			const built = new SystemBodies(new Scene(), system, new BakeQueue(renderer, system.bodies), 5, [], []);
			built.place(sceneTime(wall, 1));
			for (const { index, parent } of system.bodies) {
				const { x, z } = built.positionOf(parent ?? index);
				flat.set(x, 0, z).normalize();
				const bearing = bearingAt(system, index, wall);
				expect(flat.distanceTo(new Vector3(Math.cos(bearing), 0, -Math.sin(bearing))), system.bodies[index].name).toBeLessThan(1e-6);
				const crossing = firstCrossing(system, index, wall);
				expect(crossing - wall).toBeGreaterThanOrEqual(0);
				expect(crossing - wall).toBeLessThan(SWEEP_MS);
				expect(beamAngle(wall, crossing)).toBeCloseTo(bearing, 6);
			}
		}
	});
});

describe('inclined orbits', () => {
	const withMoons = Object.values(STARS_BY_ID)
		.map(star => generateSystem(star))
		.find(({ bodies: all }) => all.some(({ parent }) => parent !== null))!;

	/** Distance of a point from a polyline of the world, the closest point of any segment. */
	const distanceToLine = (point: Vector3, line: OrbitLine) => {
		line.updateMatrixWorld(true);
		const positions = line.geometry.getAttribute('position');
		const [from, to, along, offset] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
		let closest = Infinity;
		for (let i = 0; i + 1 < positions.count; i++) {
			from.fromBufferAttribute(positions, i).applyMatrix4(line.matrixWorld);
			to.fromBufferAttribute(positions, i + 1).applyMatrix4(line.matrixWorld);
			along.subVectors(to, from);
			const share = Math.min(1, Math.max(0, offset.subVectors(point, from).dot(along) / along.lengthSq()));
			closest = Math.min(closest, offset.copy(from).addScaledVector(along, share).distanceTo(point));
		}
		return closest;
	};

	test('every body stays on its own orbit line, whatever its inclination, and the bodies leave the ecliptic', () => {
		const built = new SystemBodies(new Scene(), withMoons, new BakeQueue(renderer, withMoons.bodies), 5, [], []);
		let highest = 0;
		for (const time of [0, 11.5, 480, 90_000]) {
			built.place(time);
			for (const [index, body] of built.bodies.entries()) {
				const position = built.positionOf(index);
				expect(Number.isFinite(position.x + position.y + position.z), withMoons.bodies[index].name).toBe(true);
				highest = Math.max(highest, Math.abs(position.y - (withMoons.bodies[index].parent === null ? 0 : built.positionOf(withMoons.bodies[index].parent!).y)));
				if (body.orbit instanceof OrbitLine) expect(distanceToLine(position, body.orbit), `${withMoons.bodies[index].name} at ${time}`).toBeLessThan(0.05 + 1e-6 * position.length());
			}
		}
		expect(highest).toBeGreaterThan(0.01);
	});
});

describe('closestOf', () => {
	test('a gas giant keeps the camera further out, in its radii, than any other world, and the colony world lets it closest', () => {
		const mixed = Object.values(STARS_BY_ID)
			.map(star => generateSystem(star))
			.find(({ bodies: all, colony }) => all.some(({ archetype, index }) => archetype === 'gas' && index !== colony) && all.some(({ archetype, index }) => archetype !== 'gas' && index !== colony))!;
		const built = new SystemBodies(new Scene(), mixed, new BakeQueue(renderer, mixed.bodies), 5, [], []);
		const radii = (index: number) => built.closestOf(index) / built.radiusOf(index);
		const gas = mixed.bodies.find(({ archetype, index }) => archetype === 'gas' && index !== mixed.colony)!;
		const other = mixed.bodies.find(({ archetype, index }) => archetype !== 'gas' && index !== mixed.colony)!;
		expect(radii(gas.index)).toBeGreaterThan(radii(other.index));
		expect(radii(mixed.colony)).toBeLessThan(radii(other.index));
	});
});

describe('overviewPosition', () => {
	test('the whole system by default, and closer from a body so its planet stays in view', () => {
		const wide = bodies.overviewPosition().length();
		const planet = system.bodies[SIGNAL].parent ?? SIGNAL;
		const near = bodies.overviewPosition(SIGNAL);
		expect(near.length()).toBeLessThan(wide);
		expect(near.length()).toBeGreaterThan(bodies.positionOf(planet).length());
		expect(near.clone().normalize().distanceTo(bodies.overviewPosition().normalize())).toBeLessThan(1e-9);
	});

	test.each([
		['a portrait phone', 412 / 915],
		['a landscape screen', 16 / 9],
	])('the planet of the body a zoom out leaves is inside the view on %s', (_, aspect) => {
		const view = new PerspectiveCamera(OVERVIEW_FOV, aspect, 0.05, bodies.far);
		const wide = bodies.overviewPosition().length();
		let fitted = 0;
		for (const { index, parent } of system.bodies) {
			const planet = parent ?? index;
			view.position.copy(bodies.overviewPosition(index, aspect));
			view.lookAt(0, 0, 0);
			view.updateMatrixWorld();
			/** Past the whole system's view the zoom out stays at it, which the next test holds. */
			if (view.position.length() >= wide - 1e-9) continue;
			fitted++;
			const { x, y } = bodies.positionOf(planet).clone().project(view);
			expect(Math.abs(x)).toBeLessThan(1);
			expect(Math.abs(y)).toBeLessThan(1);
		}
		expect(fitted).toBeGreaterThan(0);
	});

	test('never wider than the whole system, even from the outermost planet', () => {
		const wide = bodies.overviewPosition().length();
		for (const { index } of system.bodies) expect(bodies.overviewPosition(index).length()).toBeLessThanOrEqual(wide + 1e-9);
	});
});
