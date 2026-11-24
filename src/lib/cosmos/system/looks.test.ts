import { describe, expect, test } from 'bun:test';
import { STARS_BY_ID } from '#data/stars.js';
import { STAR_CHART_TARGETS } from '#data/starship.js';
import { generateSystem } from '#data/systems.js';
import { lookOf, occludersOf, starLook } from './looks.js';

describe.each(STAR_CHART_TARGETS)('%s', starId => {
	const system = generateSystem(STARS_BY_ID[starId]);
	const { bodies } = system;
	const looks = bodies.map(body => lookOf(body, system));
	const planets = bodies.filter(body => body.parent === null);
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

	test('a layout computed again from a copy of the system is the same', () => {
		const copy = structuredClone(system);
		for (const body of bodies) {
			const [first, second] = [looks[body.index], lookOf(copy.bodies[body.index], copy)];
			expect(second.distance, body.name).toBe(first.distance);
			expect(second.spin, body.name).toBe(first.spin);
			expect(second.perihelion, body.name).toBe(first.perihelion);
			expect(second.pole, body.name).toEqual(first.pole);
		}
	});
});

test('a star turns from orange to blue with its temperature and keeps the Sun white', () => {
	const star = (temperature?: number) => ({ ...STARS_BY_ID.sol, temperature });
	expect(starLook(star(5772)).tint).toBe('#ffffff');
	expect(starLook(star(2000)).tint).toBe(starLook(star()).tint);
	expect(starLook(star(30000)).tint).toBe('#c8d6ff');
});
