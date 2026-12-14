import { describe, expect, test } from 'bun:test';
import { Vector3 } from 'three/webgpu';
import { COSMOS_OBJECTS_BY_ID } from '#data/cosmos.js';
import { apparentMagnitude, directionFrom, equatorial, NEARBY_STARS, SOL, starColor, starDistance, STARS_BY_ID } from '#data/stars.js';
import { CHARTS_NEEDED, DRIVES, STAR_CHART_TARGETS } from '#data/starship.js';
import { EARTH_POLE, GALAXY_CORE, GALAXY_NORMAL } from '#lib/cosmos/space.js';

const direction = (ra: number, dec: number) => new Vector3(...equatorial(ra, dec));
const DEGREE = Math.PI / 180;

describe('equatorial', () => {
	test('puts the north celestial pole on EARTH_POLE', () => {
		expect(direction(0, 90).angleTo(EARTH_POLE)).toBeLessThan(1e-4);
	});

	test("lands the galactic pole and center on the scene's galactic frame", () => {
		expect(direction(192.85948, 27.12825).angleTo(GALAXY_NORMAL)).toBeLessThan(0.05 * DEGREE);
		expect(direction(266.40499, -28.93617).angleTo(GALAXY_CORE)).toBeLessThan(0.05 * DEGREE);
	});
});

describe('NEARBY_STARS', () => {
	test('every position lies `distance` light-years from the Sun', () => {
		expect(Math.hypot(...SOL.position)).toBeCloseTo(0, 12);
		expect(SOL.distance).toBe(0);
		for (const star of NEARBY_STARS) expect(Math.hypot(...star.position)).toBeCloseTo(star.distance, 8);
	});

	test('the Sun seen from Tau Ceti shines between magnitude 2.5 and 2.7', () => {
		const magnitude = apparentMagnitude(SOL, STARS_BY_ID.tau_ceti);
		expect(magnitude).toBeGreaterThan(2.5);
		expect(magnitude).toBeLessThan(2.7);
	});

	test('directionFrom: from the Sun it is the star position normalized, the Sun seen from a star is the exact opposite', () => {
		for (const id of STAR_CHART_TARGETS) {
			const star = STARS_BY_ID[id];
			const seen = directionFrom(SOL, star);
			const expected = star.position.map(axis => axis / star.distance);
			for (const axis of [0, 1, 2]) expect(seen[axis]).toBeCloseTo(expected[axis], 12);
			const back = directionFrom(star, SOL);
			for (const axis of [0, 1, 2]) expect(back[axis]).toBeCloseTo(-seen[axis], 12);
		}
	});

	test('directionFrom: another star shifts by its parallax, and the result is a unit vector', () => {
		const [tau, epsilon] = [STARS_BY_ID.tau_ceti, STARS_BY_ID.epsilon_indi];
		const seen = directionFrom(tau, epsilon);
		expect(Math.hypot(...seen)).toBeCloseTo(1, 12);
		const fromSun = directionFrom(SOL, epsilon);
		expect(Math.hypot(seen[0] - fromSun[0], seen[1] - fromSun[1], seen[2] - fromSun[2])).toBeGreaterThan(0.1);
	});

	test('Sirius is the brightest system seen from the Sun', () => {
		const brightest = NEARBY_STARS.filter(star => star !== SOL).sort((a, b) => apparentMagnitude(a, SOL) - apparentMagnitude(b, SOL))[0];
		expect(brightest.id).toBe('sirius');
	});

	test('catalogue contract', () => {
		const ids = NEARBY_STARS.map(star => star.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const star of NEARBY_STARS) {
			expect(star.id).toMatch(/^[a-z0-9]+(_[a-z0-9]+)*$/);
			expect(star.distance).toBeLessThanOrEqual(100);
			expect(starColor(star)).toBeDefined();
			expect(COSMOS_OBJECTS_BY_ID[star.id]).toBeUndefined();
		}
		const near = NEARBY_STARS.filter(star => star.distance <= 12.5 && star !== SOL);
		expect(near.filter(star => star.kind === 'sunlike').map(star => star.id)).toEqual(['epsilon_indi', 'tau_ceti']);
		expect(near.filter(star => star.kind === 'active').map(star => star.id)).toEqual(['epsilon_eridani']);
	});

	test('starDistance is symmetric and measures from the Sun like `distance`', () => {
		for (const star of NEARBY_STARS) {
			expect(Math.abs(starDistance('sol', star.id) - star.distance)).toBeLessThan(1e-9);
			expect(starDistance(star.id, 'tau_ceti')).toBe(starDistance('tau_ceti', star.id));
		}
	});

	test('within the Orion reach only two Sun-like stars and one active star lie around the Sun', () => {
		const inReach = NEARBY_STARS.filter(star => star !== SOL && starDistance('sol', star.id) <= DRIVES.orion.reach);
		expect(inReach.filter(star => star.kind === 'sunlike').map(star => star.id)).toEqual(['epsilon_indi', 'tau_ceti']);
		expect(inReach.filter(star => star.kind === 'active').map(star => star.id)).toEqual(['epsilon_eridani']);
	});

	test('chart targets are catalogue stars, distinct, not Sol, nearest first', () => {
		const stars = STAR_CHART_TARGETS.map(id => STARS_BY_ID[id]);
		expect(stars.every(Boolean)).toBe(true);
		expect(new Set(STAR_CHART_TARGETS).size).toBe(CHARTS_NEEDED);
		expect(STAR_CHART_TARGETS).not.toContain('sol');
		expect(stars.map(star => star.distance)).toEqual(stars.map(star => star.distance).sort((a, b) => a - b));
	});
});
