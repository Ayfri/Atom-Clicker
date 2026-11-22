import { describe, expect, test } from 'bun:test';
import { Vector3 } from 'three/webgpu';
import { COSMOS_OBJECTS_BY_ID } from '#data/cosmos.js';
import { apparentMagnitude, equatorial, NEARBY_STARS, SOL, starColor, starDistance, STARS_BY_ID } from '#data/stars.js';
import { CHARTS_NEEDED, DRIVE, STAR_CHART_TARGETS } from '#data/starship.js';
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

	test('Sirius is the brightest system seen from the Sun', () => {
		const brightest = NEARBY_STARS.filter(star => star !== SOL).sort((a, b) => apparentMagnitude(a, SOL) - apparentMagnitude(b, SOL))[0];
		expect(brightest.id).toBe('sirius');
	});

	test('catalogue contract', () => {
		const ids = NEARBY_STARS.map(star => star.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const star of NEARBY_STARS) {
			expect(star.id).toMatch(/^[a-z0-9]+(_[a-z0-9]+)*$/);
			expect(star.distance).toBeLessThanOrEqual(12.5);
			expect(starColor(star)).toBeDefined();
			expect(COSMOS_OBJECTS_BY_ID[star.id]).toBeUndefined();
		}
		expect(NEARBY_STARS.filter(star => star.kind === 'sunlike' && star !== SOL).map(star => star.id)).toEqual(['epsilon_indi', 'tau_ceti']);
		expect(NEARBY_STARS.filter(star => star.kind === 'active').map(star => star.id)).toEqual(['epsilon_eridani']);
	});

	test('starDistance is symmetric and measures from the Sun like `distance`', () => {
		for (const star of NEARBY_STARS) {
			expect(Math.abs(starDistance('sol', star.id) - star.distance)).toBeLessThan(1e-9);
			expect(starDistance(star.id, 'tau_ceti')).toBe(starDistance('tau_ceti', star.id));
		}
	});

	test('within the Orion reach only two Sun-like stars and one active star lie around the Sun', () => {
		const inReach = NEARBY_STARS.filter(star => star !== SOL && starDistance('sol', star.id) <= DRIVE.reach);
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
