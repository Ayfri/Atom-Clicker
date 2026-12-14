import { describe, expect, test } from 'bun:test';
import { NEARBY_STARS, starDistance, STAR_KINDS, type StarKind, STARS_BY_ID } from '#data/stars.js';
import { DRIVE, FIRST_FLIGHT_MS, flightLabel, flightLeft, flightProgress, frontier, MOON_TRIP_MS, STAR_CHART_TARGETS, SUPPORTED_BY_HULL, TRIP_MAX_MS, tripMs } from '#data/starship.js';
import { generateSystem } from '#data/systems.js';

describe('frontier', () => {
	const ALL_KINDS = Object.keys(STAR_KINDS) as StarKind[];
	/** A star past the reach of Sol, and a star of another kind within the reach of both: the only way to it is through the bridge. */
	const PAST = NEARBY_STARS.find(star => starDistance('sol', star.id) > DRIVE.reach)!;
	const BRIDGE = NEARBY_STARS.find(star => star.id !== 'sol' && star.kind !== PAST.kind && starDistance('sol', star.id) <= DRIVE.reach && starDistance(star.id, PAST.id) <= DRIVE.reach)!;

	test('is every charted star of a supported kind within reach of Sol, in catalogue order', () => {
		expect(frontier([], ALL_KINDS)).toEqual([]);
		expect(frontier([...STAR_CHART_TARGETS].reverse(), SUPPORTED_BY_HULL)).toEqual(['epsilon_indi', 'tau_ceti']);
	});

	test('a star past the reach of Sol joins through a charted star that is within reach of both', () => {
		expect(frontier([PAST.id], ALL_KINDS)).toEqual([]);
		expect(frontier([PAST.id, BRIDGE.id], ALL_KINDS)).toEqual(NEARBY_STARS.map(({ id }) => id).filter(id => id === PAST.id || id === BRIDGE.id));
	});

	test('a bridge of a kind the ship does not survive breaks the chain', () => {
		expect(frontier([PAST.id, BRIDGE.id], ALL_KINDS.filter(kind => kind !== BRIDGE.kind))).toEqual([]);
	});
});

describe('flightProgress', () => {
	const flight = { arrivesAt: 2000, departedAt: 1000, from: 'sol', to: 'tau_ceti' };

	test('runs from 0 at the departure to 1 at the arrival, clamped on both sides', () => {
		expect(flightProgress(flight, 1000)).toBe(0);
		expect(flightProgress(flight, 1500)).toBe(0.5);
		expect(flightProgress(flight, 2000)).toBe(1);
		expect(flightProgress(flight, 9000)).toBe(1);
		expect(flightProgress(flight, 500)).toBe(0);
	});

	test('a flight with no duration is complete', () => {
		expect(flightProgress({ ...flight, arrivesAt: 1000 }, 1000)).toBe(1);
	});
});

describe('flightLeft', () => {
	const flight = { arrivesAt: 2000, departedAt: 1000, from: 'sol', to: 'tau_ceti' };

	test('counts down to the arrival, never below 0 and never above the whole flight', () => {
		expect(flightLeft(flight, 1250)).toBe(750);
		expect(flightLeft(flight, 9000)).toBe(0);
		expect(flightLeft(flight, 0)).toBe(1000);
	});
});

describe('flightLabel', () => {
	test('shows hours with two-digit minutes, then minutes, then seconds, rounding down', () => {
		expect(flightLabel(FIRST_FLIGHT_MS)).toBe('6h 00m');
		expect(flightLabel(3_600_000 + 5 * 60_000 + 59_000)).toBe('1h 05m');
		expect(flightLabel(3_599_999)).toBe('59m');
		expect(flightLabel(45_000)).toBe('45s');
	});
});

describe('tripMs', () => {
	const CETI = generateSystem(STARS_BY_ID.tau_ceti);
	const INDI = generateSystem(STARS_BY_ID.epsilon_indi);

	test('a planet and its moon, or two moons of one planet, take the shortest trip', () => {
		expect(tripMs(CETI, 3, 4)).toBe(MOON_TRIP_MS);
		expect(tripMs(INDI, 4, 5)).toBe(MOON_TRIP_MS);
	});

	test('a moon travels as its planet does', () => {
		expect(tripMs(CETI, 2, 4)).toBe(tripMs(CETI, 2, 3));
	});

	test('a long gap is capped', () => {
		expect(tripMs(INDI, 4, 0)).toBe(TRIP_MAX_MS);
	});

	test('every trip of the three systems lasts between the shortest and the cap, the same both ways', () => {
		for (const world of ['epsilon_eridani', 'epsilon_indi', 'tau_ceti'].map(id => generateSystem(STARS_BY_ID[id]))) {
			for (const from of world.bodies.keys()) {
				for (const to of world.bodies.keys()) {
					if (from === to) continue;
					const ms = tripMs(world, from, to);
					expect(ms).toBeGreaterThanOrEqual(MOON_TRIP_MS);
					expect(ms).toBeLessThanOrEqual(TRIP_MAX_MS);
					expect(ms).toBe(tripMs(world, to, from));
				}
			}
		}
	});
});
