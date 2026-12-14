import { describe, expect, test } from 'bun:test';
import { NEARBY_STARS, starDistance, STAR_KINDS, type StarKind, STARS_BY_ID } from '#data/stars.js';
import {
	crossingOf,
	deepScanReadyAt,
	DRIVES,
	FIRST_FLIGHT_MS,
	firstCrossing,
	flightLabel,
	flightLeft,
	flightProgress,
	frontier,
	MIN_LOCATE_MS,
	MOON_TRIP_MS,
	nextCrossing,
	passStart,
	SIZE_FASTEST_RADIUS,
	SIZE_SLOWEST_RADIUS,
	sizeFactor,
	STAR_CHART_TARGETS,
	SUPPORTED_BY_HULL,
	SWEEP_MS,
	TRIP_MAX_MS,
	tripMs,
} from '#data/starship.js';
import { rangeAt } from '#data/systemLayout.js';
import { type GeneratedSystem, generateSystem, passOf } from '#data/systems.js';

const DRIVE = DRIVES.orion;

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

describe('scanner timing', () => {
	const START = Date.UTC(2026, 10, 24, 9, 30);
	const systems = Object.values(STARS_BY_ID).map(star => generateSystem(star));
	const nearOf = ({ bodies, colony }: GeneratedSystem) => bodies.filter(body => body.index !== colony && (body.parent ?? body.index) === (bodies[colony].parent ?? colony));

	test('the giant a colony moon orbits and its sibling moons are found at once and located within 15 s, whatever their size', () => {
		const moons = systems.filter(({ bodies, colony }) => bodies[colony].parent !== null);
		expect(moons.length).toBeGreaterThan(0);
		for (const system of moons) {
			const near = nearOf(system);
			expect(near.length).toBeGreaterThan(0);
			for (const { index } of near) {
				expect(firstCrossing(system, index, START)).toBe(START);
				expect(nextCrossing(system, index, START) - START).toBeLessThanOrEqual(15_000);
				expect(nextCrossing(system, index, START)).toBeGreaterThan(START);
			}
		}
	});

	test('every other body is detected within a turn and located after the delay of its range and size, never before 20 s times its size factor', () => {
		for (const system of systems) {
			const near = nearOf(system).map(({ index }) => index);
			const far = system.bodies.filter(({ index }) => index !== system.colony && !near.includes(index));
			for (const pass of [1, 2]) {
				const heard = far.filter(body => passOf(body) === pass);
				if (heard.length === 0) continue;
				const delays = heard.map(body => ({ body, delay: (nextCrossing(system, body.index, START) - firstCrossing(system, body.index, START)) / sizeFactor(body.radius), range: rangeAt(system, body.index, START) }));
				for (const body of heard) expect(firstCrossing(system, body.index, START) - START).toBeLessThan(SWEEP_MS);
				const sorted = [...delays].sort((a, b) => a.range - b.range);
				for (let i = 1; i < sorted.length; i++) expect(sorted[i].delay).toBeGreaterThanOrEqual(sorted[i - 1].delay - 1e-6);
				expect(sorted.at(-1)!.delay).toBeCloseTo(SWEEP_MS, 3);
				expect(sorted[0].delay).toBeGreaterThanOrEqual(MIN_LOCATE_MS - 1e-6);
			}
		}
	});

	test('pass 1 starts with the station and pass 2 with the deep scan, deepScanReadyAt waits for the mast and the last planet', () => {
		const system = generateSystem(STARS_BY_ID.tau_ceti);
		const piece = (at: number) => ({ at, ms: 300_000 });
		const pieces = [piece(START), piece(START), piece(START), piece(START)];
		expect(passStart({ pieces: [] }, 1)).toBeNull();
		expect(passStart({ pieces: [] }, 2)).toBeNull();
		expect(passStart({ pieces }, 1)).toBe(START + 300_000);
		expect(passStart({ pieces }, 2)).toBeNull();
		expect(passStart({ deepScanAt: START + 5, pieces: pieces.slice(0, 1) }, 2)).toBe(START + 5);
		expect(deepScanReadyAt(system, pieces.slice(0, 3))).toBeNull();
		const planets = system.bodies.filter(body => body.index !== system.colony && passOf(body) === 1);
		const located = Math.max(...planets.map(({ index }) => crossingOf(system, index, { pieces }, nextCrossing)!));
		expect(located).toBeGreaterThan(START + 300_000);
		expect(deepScanReadyAt(system, pieces)).toBe(located);
		expect(deepScanReadyAt(system, [...pieces.slice(0, 3), piece(START + 86_400_000)])).toBe(START + 86_400_000 + 300_000);
	});

	test('sizeFactor is 2 for the smallest bodies and 0.5 for the biggest, 1 halfway on a log scale, and falls with the radius', () => {
		expect(sizeFactor(SIZE_SLOWEST_RADIUS / 10)).toBeCloseTo(2, 9);
		expect(sizeFactor(SIZE_SLOWEST_RADIUS)).toBeCloseTo(2, 9);
		expect(sizeFactor(SIZE_FASTEST_RADIUS)).toBeCloseTo(0.5, 9);
		expect(sizeFactor(SIZE_FASTEST_RADIUS * 4)).toBeCloseTo(0.5, 9);
		expect(sizeFactor(Math.sqrt(SIZE_SLOWEST_RADIUS * SIZE_FASTEST_RADIUS))).toBeCloseTo(1, 9);
		let last = Infinity;
		for (let radius = 0.01; radius < 20; radius *= 1.3) {
			expect(sizeFactor(radius)).toBeLessThanOrEqual(last);
			last = sizeFactor(radius);
		}
	});
});
