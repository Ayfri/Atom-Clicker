import { describe, expect, test } from 'bun:test';
import { Color, MathUtils } from 'three/webgpu';
import { NEARBY_STARS, type NearbyStar, SOL, type StarKind, STARS_BY_ID } from '#data/stars.js';
import { STAR_CHART_TARGETS } from '#data/starship.js';
import { sceneDistanceOf, STAR_CLEARANCE } from '#data/systemLayout.js';
import { generateSystem, INCLINATION_DEGREES } from '#data/systems.js';
import { EARTH_RADIUS, SUN_RADIUS } from '../space.js';
import { clearanceOf, lookOf, occludersOf, starLook, starTint } from './looks.js';

describe.each(STAR_CHART_TARGETS)('%s', starId => {
	const system = generateSystem(STARS_BY_ID[starId]);
	const { bodies } = system;
	const looks = bodies.map(body => lookOf(body, system));
	const planets = bodies.filter(body => body.kind === 'planet');
	const starRadius = starLook(system).radius;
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

test('a star turns from red-orange to blue-white with its temperature and keeps the Sun white', () => {
	expect(starTint(5772)).toBe('#ffffff');
	expect(starTint(2000)).toBe(starTint());
	expect(starTint(30000)).toBe(starTint(25000));
	const channels = (kelvins: number) => new Color(starTint(kelvins)).toArray().map(channel => Math.round(255 * channel));
	let previous = -Infinity;
	for (let kelvins = 2700; kelvins <= 25000; kelvins += 50) {
		const [red, , blue] = channels(kelvins);
		expect(blue - red, `${kelvins} K`).toBeGreaterThanOrEqual(previous);
		previous = blue - red;
	}
	const [[coolRed, , coolBlue], [hotRed, , hotBlue]] = [channels(2700), channels(25000)];
	expect(coolRed - coolBlue).toBeGreaterThan(150);
	expect(hotBlue - hotRed).toBeGreaterThan(80);
	expect(starTint(25000)).not.toBe(starTint(10000));
});

/** A star of the expected ranges of the newer kinds, on its own id since `generateSystem` caches by id. */
const synthetic = (id: string, kind: StarKind, radius: number, mass: number, temperature?: number): NearbyStar => ({ ...STARS_BY_ID.tau_ceti, id, kind, mass, planets: [], radius, temperature });
const SYNTHETIC = [
	synthetic('test_aldebaran', 'giant', 45, 1.16, 3900),
	synthetic('test_arcturus', 'giant', 25, 1.08, 4290),
	synthetic('test_pollux', 'giant', 9, 1.9, 4586),
	synthetic('test_small_giant', 'giant', 2.5, 1.5, 5000),
	synthetic('test_huge_giant', 'giant', 50, 1.2, 3500),
	synthetic('test_hot_white_dwarf', 'whitedwarf', 0.008, 0.6, 25000),
	synthetic('test_cool_white_dwarf', 'whitedwarf', 0.015, 0.6, 6000),
	synthetic('test_vega', 'hot', 2.5, 2.1, 9600),
	synthetic('test_b_star', 'hot', 3, 3, 12000),
	synthetic('test_red_dwarf', 'reddwarf', 0.1, 0.09, 2700),
	synthetic('test_neutron', 'neutron', 1.4e-5, 1.4, 600000),
	synthetic('test_bare_neutron', 'neutron', 1.4e-5, 1.4),
];
const ALL_STARS = [...NEARBY_STARS.filter(star => star !== SOL), ...SYNTHETIC];

describe.each(ALL_STARS.map(star => [star.id, star] as const))('star look of %s', (_, star) => {
	const system = generateSystem(star);
	const { radius, tint } = starLook(system);
	const planets = system.bodies.filter(body => body.kind === 'planet').map(body => lookOf(body, system));

	test('is finite, positive and tinted', () => {
		expect(Number.isFinite(radius)).toBe(true);
		expect(radius).toBeGreaterThan(0);
		expect(tint).toMatch(/^#[0-9a-f]{6}$/);
	});

	test('stays inside every orbit with the clearance the layout keeps, even at its innermost planet', () => {
		expect(clearanceOf(system)).toBeGreaterThanOrEqual(STAR_CLEARANCE * radius * (1 - 1e-9));
		const { distance, eccentricity = 0, radius: planetRadius } = planets[0];
		expect(distance * (1 - eccentricity) - planetRadius).toBeGreaterThan(radius);
	});

	test('is never drawn bigger than its true size from the Earth size up, and a tiny star never smaller than its true size', () => {
		const truth = SUN_RADIUS * star.radius;
		if (truth >= EARTH_RADIUS) expect(radius).toBeLessThanOrEqual(truth);
		else expect(radius).toBeGreaterThan(truth);
	});

	test('a giant is drawn smaller than its star, except around a dead star, and bigger than its moons', () => {
		for (const body of system.bodies) {
			if (body.archetype !== 'gas') continue;
			const drawn = lookOf(body, system).radius;
			const worlds = system.bodies.filter(({ archetype, kind }) => kind === 'planet' && archetype !== 'gas').map(world => lookOf(world, system).radius);
			if (SUN_RADIUS * star.radius >= EARTH_RADIUS) expect(drawn, body.name).toBeLessThanOrEqual(Math.max(radius, 1.3 * Math.max(0, ...worlds), 2));
			for (const moon of system.bodies.filter(({ parent }) => parent === body.index)) expect(drawn, moon.name).toBeGreaterThan(2 * lookOf(moon, system).radius);
		}
	});

	test('never fills the overview nor the colony sky', () => {
		const reach = 1.8 * Math.max(...planets.map(({ distance, eccentricity = 0 }) => distance * (1 + eccentricity)));
		expect(radius / reach).toBeLessThan(0.04);
		const colony = system.bodies[system.colony];
		expect(lookOf(system.bodies[colony.parent ?? colony.index], system).distance / radius).toBeGreaterThan(4);
	});
});
