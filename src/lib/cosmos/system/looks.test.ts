import { describe, expect, test } from 'bun:test';
import { MathUtils } from 'three/webgpu';
import { NEARBY_STARS, SOL, STARS_BY_ID } from '#data/stars.js';
import { STAR_CHART_TARGETS } from '#data/starship.js';
import { sceneDistanceOf } from '#data/systemLayout.js';
import { generateSystem, INCLINATION_DEGREES } from '#data/systems.js';
import { lookOf, occludersOf, starLook } from './looks.js';

describe.each(STAR_CHART_TARGETS)('%s', starId => {
	const system = generateSystem(STARS_BY_ID[starId]);
	const { bodies } = system;
	const looks = bodies.map(body => lookOf(body, system));
	const planets = bodies.filter(body => body.kind === 'planet');
	const starRadius = starLook(system.star).radius;
	const moonsOf = (planet: number) => bodies.filter(body => body.parent === planet);

	test('planets keep their order and stay clear of the star, even at their closest point', () => {
		planets.forEach(({ index, name }, i) => {
			const { distance, eccentricity = 0, radius } = looks[index];
			expect(distance * (1 - eccentricity) - radius, name).toBeGreaterThan(1.5 * starRadius);
			if (i > 0) expect(distance, name).toBeGreaterThan(looks[planets[i - 1].index].distance);
		});
	});

	test('moons keep their order, clear their planet and lie within half the gap to the nearest other planet', () => {
		for (const planet of planets) {
			const parent = looks[planet.index];
			const gap = Math.min(...planets.filter(other => other !== planet).map(other => Math.abs(looks[other.index].distance - parent.distance)));
			moonsOf(planet.index).forEach(({ index, name }, i, moons) => {
				const { distance, radius } = looks[index];
				expect(distance - radius, name).toBeGreaterThan(1.2 * parent.radius);
				expect(distance + radius, name).toBeLessThan(gap / 2);
				if (i > 0) expect(distance, name).toBeGreaterThan(looks[moons[i - 1].index].distance);
			});
		}
	});

	test('no moon reaches the star', () => {
		for (const planet of planets) {
			const { distance, eccentricity = 0 } = looks[planet.index];
			for (const { index, name } of moonsOf(planet.index)) expect(distance * (1 - eccentricity) - looks[index].distance - looks[index].radius, name).toBeGreaterThan(1.5 * starRadius);
		}
	});

	test('a giant is shaded by its moons, a moon by its planet and its sibling, any other planet by nothing', () => {
		for (const body of bodies) {
			const occluders = occludersOf(body, system);
			const shadows = occluders.map(({ id }) => id);
			/** The shader reads the center a drawn `Body` writes under its object id, and casts the shadow with the radius it is drawn at. */
			for (const { id, radius } of occluders) expect(radius, `${body.name} shaded by ${id}`).toBe(looks[bodies.find(other => other.id === id)!.index].radius);
			const expected =
				body.parent === null
					? moonsOf(body.index).map(({ id }) => id)
					: [bodies[body.parent].id, ...moonsOf(body.parent).flatMap(({ id, index }) => (index === body.index ? [] : [id]))];
			expect(new Set(shadows), body.name).toEqual(new Set(expected));
			expect(shadows.length, body.name).toBeLessThanOrEqual(2);
		}
	});

	test('sceneDistanceOf runs through the planets, increases with the AU and keeps a comet out of the star at its closest point', () => {
		planets.forEach(({ index, orbit }) => expect(sceneDistanceOf(system, orbit.distance)).toBeCloseTo(looks[index].distance, 6));
		const last = planets.at(-1)!.orbit.distance;
		let previous = 0;
		for (let au = 0.01 * last; au < 4 * last; au *= 1.05) {
			const distance = sceneDistanceOf(system, au);
			expect(distance, `${au} AU`).toBeGreaterThan(previous);
			previous = distance;
		}
		for (const { index, name, orbit } of bodies.filter(body => body.kind === 'comet')) {
			expect(looks[index].distance * (1 - orbit.eccentricity) - looks[index].radius, name).toBeGreaterThan(1.5 * starRadius);
		}
	});

	test('a belt between two planets lies between them in the scene, and its asteroids stay within its range', () => {
		const belts = bodies.filter(body => body.kind === 'belt' && !body.deep);
		for (const belt of belts) {
			const below = planets.filter(planet => planet.orbit.distance < belt.orbit.distance).at(-1)!;
			const above = planets.find(planet => planet.orbit.distance > belt.orbit.distance)!;
			expect(looks[belt.index].distance).toBeGreaterThan(looks[below.index].distance);
			expect(looks[belt.index].distance).toBeLessThan(looks[above.index].distance);
			for (const asteroid of bodies.filter(body => body.kind === 'asteroid' && body.revealedBy === belt.index)) {
				expect(looks[asteroid.index].distance).toBeGreaterThan(looks[below.index].distance);
				expect(looks[asteroid.index].distance).toBeLessThan(looks[above.index].distance);
			}
		}
		const outer = bodies.find(body => body.kind === 'belt' && body.deep)!;
		expect(looks[outer.index].distance).toBeGreaterThan(looks[planets.at(-1)!.index].distance);
	});

	test('every orbit is inclined within the range of its kind, and the system is not flat', () => {
		for (const body of bodies) {
			const { inclination = NaN, node = NaN } = looks[body.index];
			const [low, high] = INCLINATION_DEGREES[body.kind];
			expect(MathUtils.radToDeg(inclination), body.name).toBeGreaterThanOrEqual(low - 1e-9);
			expect(MathUtils.radToDeg(inclination), body.name).toBeLessThanOrEqual(high + 1e-9);
			expect(node, body.name).toBeGreaterThanOrEqual(0);
			expect(node, body.name).toBeLessThan(2 * Math.PI);
		}
		expect(planets.some(({ index }) => looks[index].inclination! > 0.005)).toBe(true);
	});

	test('a layout computed again from a copy of the system is the same', () => {
		const copy = structuredClone(system);
		for (const body of bodies) {
			const [first, second] = [looks[body.index], lookOf(copy.bodies[body.index], copy)];
			expect(second.distance, body.name).toBe(first.distance);
			expect(second.spin, body.name).toBe(first.spin);
			expect(second.perihelion, body.name).toBe(first.perihelion);
			expect(second.pole, body.name).toEqual(first.pole);
			expect(second.inclination, body.name).toBe(first.inclination);
			expect(second.node, body.name).toBe(first.node);
		}
	});
});

test('no look of any catalogue body has a NaN or an infinite number', () => {
	for (const star of NEARBY_STARS.filter(entry => entry !== SOL)) {
		const system = generateSystem(star);
		for (const body of system.bodies) {
			const { distance, eccentricity = 0, inclination, node, period, phase, radius, spin } = lookOf(body, system);
			for (const value of [distance, eccentricity, inclination!, node!, period, phase, radius, spin === 'locked' ? 0 : spin]) expect(Number.isFinite(value), `${body.id} ${body.name}`).toBe(true);
			expect(distance, body.id).toBeGreaterThan(0);
		}
	}
});

test('a star turns from orange to blue with its temperature and keeps the Sun white', () => {
	const star = (temperature?: number) => ({ ...STARS_BY_ID.sol, temperature });
	expect(starLook(star(5772)).tint).toBe('#ffffff');
	expect(starLook(star(2000)).tint).toBe(starLook(star()).tint);
	expect(starLook(star(30000)).tint).toBe('#c8d6ff');
});
