import { beforeEach, describe, expect, test } from 'bun:test';
import { Group, Quaternion, Scene, Vector3, type WebGPURenderer } from 'three/webgpu';
import { STARS_BY_ID } from '#data/stars.js';
import { generateSystem } from '#data/systems.js';
import type { GalaxyTrip } from '#lib/types/game.js';
import { TURN } from '../space.js';
import { BakeQueue } from './bakeQueue.js';
import { parkingSpot, type RouteWorld, ShipRoute } from './shipRoute.js';
import { SystemBodies } from './systemBodies.js';
import { WallPace } from './wallPace.js';

/** Bodies on circles, one scene second per real one: planets 0 and 1 around the star, moons 2 and 3 around planet 0. */
const ORBITS = [
	{ around: null, period: 130, phase: 0, radius: 100 },
	{ around: null, period: 283, phase: Math.PI, radius: 200 },
	{ around: 0, period: 5, phase: 0, radius: 10 },
	{ around: 0, period: 5, phase: Math.PI, radius: 10 },
] as const;
const PLANET_TRIP: GalaxyTrip = { arrivesAt: 600_000, departedAt: 0, from: 0, to: 1 };
const MOON_TRIP: GalaxyTrip = { arrivesAt: 60_000, departedAt: 0, from: 2, to: 3 };

let route: ShipRoute;
let scene = 0;
let ship: { group: Group };

/** Where a body is at a scene time: counterclockwise seen from above, the way the bodies of the scene orbit. */
const positionAt = (index: number, time: number, out: Vector3): Vector3 => {
	const { around, period, phase, radius } = ORBITS[index];
	const angle = phase + (TURN * time) / period;
	out.set(Math.cos(angle) * radius, 0, -Math.sin(angle) * radius);
	return around === null ? out : out.add(positionAt(around, time, new Vector3()));
};

const world: RouteWorld = {
	centerOf: (from, to) => {
		const planet = (index: number) => ORBITS[index].around ?? index;
		return planet(from) === planet(to) ? planet(from) : null;
	},
	looks: ORBITS.map(() => ({ radius: 1 })),
	positionAt,
	positionOf: index => (index === null ? new Vector3() : positionAt(index, scene, new Vector3())),
};

const spotAt = (index: number, time: number) => parkingSpot(positionAt(index, time, new Vector3()), 1, new Vector3());

/** Places the ship `now` ms into a trip that started at 0, the scene running at the real pace. */
const place = (now: number, trip: GalaxyTrip | null = PLANET_TRIP) => {
	scene = now / 1000;
	route.place(ship, world, 0, trip, { dt: 0, now, rate: 1, scene });
};

/** Angle of the ship around the star, growing the way the bodies orbit. */
const angle = () => Math.atan2(-ship.group.position.z, ship.group.position.x);
const turned = (from: number, to: number) => ((to - from + 3 * Math.PI) % TURN) - Math.PI;

/** The drawn line, from the ship to the destination, with the distance each point has left to the destination. */
const drawn = (of = route) => {
	const { attributes, drawRange } = of.line.geometry;
	return {
		lefts: Array.from({ length: drawRange.count }, (_, i) => attributes.lineDistance.getX(i)),
		positions: Array.from({ length: drawRange.count }, (_, i) => new Vector3().fromBufferAttribute(attributes.position, i)),
	};
};

/** Distance from `center` of the closest point of a polyline. */
const closestTo = (points: readonly Vector3[], center = new Vector3()) => {
	const segment = new Vector3();
	let closest = Infinity;
	for (let i = 0; i + 1 < points.length; i++) {
		const along = segment.subVectors(points[i + 1], points[i]);
		const share = Math.min(1, Math.max(0, center.clone().sub(points[i]).dot(along) / along.lengthSq()));
		closest = Math.min(closest, points[i].clone().addScaledVector(along, share).distanceTo(center));
	}
	return closest;
};

beforeEach(() => {
	route = new ShipRoute();
	ship = { group: new Group() };
});

describe('a trip between two planets', () => {
	test('the ship is at the departure spot when it leaves, and on the destination spot where it will be when it arrives', () => {
		place(0);
		expect(ship.group.position.distanceTo(spotAt(0, 0))).toBeLessThan(1e-6);
		place(PLANET_TRIP.arrivesAt);
		expect(ship.group.position.distanceTo(spotAt(1, 600))).toBeLessThan(1e-6);
		expect(ship.group.position.distanceTo(spotAt(1, 0))).toBeGreaterThan(10);
	});

	test('the arc ends on the predicted arrival spot, not on where the destination is now', () => {
		place(300_000);
		const end = drawn().positions.at(-1)!;
		expect(end.distanceTo(spotAt(1, 600))).toBeLessThan(1e-3);
		expect(end.distanceTo(spotAt(1, 300))).toBeGreaterThan(10);
	});

	test('a change of the scene pace moves only the arrival: the arc is still laid the way the bodies orbit, to the arrival at the new pace', () => {
		route.place(ship, world, 0, PLANET_TRIP, { dt: 0, now: 100_000, rate: 1, scene: 100 });
		route.place(ship, world, 0, PLANET_TRIP, { dt: 0, now: 101_000, rate: 0.05, scene: 100.05 });
		const { positions } = drawn();
		expect(positions.at(-1)!.distanceTo(spotAt(1, 100.05 + 24.95))).toBeLessThan(1e-3);
		let total = 0;
		for (let i = 1; i < positions.length; i++) {
			const step = turned(Math.atan2(-positions[i - 1].z, positions[i - 1].x), Math.atan2(-positions[i].z, positions[i].x));
			expect(step).toBeGreaterThan(0);
			total += step;
		}
		expect(total).toBeLessThan(TURN);
	});

	test('a trip the game stamped a moment ago leaves from the spot where the ship waits, wherever its clock puts the departure', () => {
		scene = 100;
		route.place(ship, world, 0, { ...PLANET_TRIP, arrivesAt: 700_000, departedAt: 99_400 }, { dt: 0, now: 100_000, rate: 1, scene });
		expect(ship.group.position.distanceTo(spotAt(0, 100))).toBeLessThan(1e-6);
	});

	test('the ship lands without a jump: it is continuous at arrivesAt, then follows the spot the destination has while the game lands the trip', () => {
		place(PLANET_TRIP.arrivesAt - 1);
		const before = ship.group.position.clone();
		place(PLANET_TRIP.arrivesAt);
		expect(ship.group.position.distanceTo(before)).toBeLessThan(0.05);
		place(PLANET_TRIP.arrivesAt + 1500);
		expect(ship.group.position.distanceTo(spotAt(1, 601.5))).toBeLessThan(1e-6);
	});

	test('between bodies on opposite sides of the star the arc never comes closer to it than its nearer end', () => {
		place(0);
		const nearer = Math.min(spotAt(0, 0).length(), spotAt(1, 600).length());
		for (const now of [0, 120_000, 300_000, 480_000]) {
			place(now);
			expect(closestTo(drawn().positions)).toBeGreaterThanOrEqual(nearer * 0.99);
		}
		/** The straight line between the two spots goes through the star's neighborhood. */
		expect(closestTo([spotAt(0, 0), spotAt(1, 600)])).toBeLessThan(nearer * 0.6);
	});

	test('the ship goes the way the bodies orbit, and faster where it is close to the star', () => {
		place(0);
		const start = angle();
		place(12_000);
		const early = turned(start, angle());
		place(588_000);
		const late = angle();
		place(600_000);
		const end = turned(late, angle());
		expect(early).toBeGreaterThan(0);
		expect(end).toBeGreaterThan(0);
		/** The arc starts at half the distance of where it ends: by Kepler's second law the angle covered in the same time is about four times larger. */
		expect(early).toBeGreaterThan(2 * end);
	});

	test('the dashed line is what is left of the arc, from the ship to the arrival spot, and the dashes stay where they are', () => {
		place(200_000);
		const first = drawn();
		place(500_000);
		const second = drawn();
		expect(second.positions[0].distanceTo(ship.group.position)).toBeLessThan(1e-3);
		expect(second.positions.at(-1)!.distanceTo(spotAt(1, 600))).toBeLessThan(1e-3);
		expect(second.lefts.at(-1)).toBe(0);
		expect(second.lefts[0]).toBeLessThan(first.lefts[0]);
		expect(second.lefts[0]).toBeCloseTo(
			second.positions.slice(1).reduce((sum, point, i) => sum + point.distanceTo(second.positions[i]), 0),
			1,
		);
		/** The pattern counts from the destination: a point both frames draw has the same distance left to it. */
		expect(first.lefts.at(-2)).toBeCloseTo(second.lefts.at(-2)!, 3);
	});

	test('the line shows during the trip only', () => {
		place(1000);
		expect(route.line.visible).toBe(true);
		place(1000, null);
		expect(route.line.visible).toBe(false);
	});
});

describe('the frames drawn', () => {
	/** Plays the frames at the wall times `frames` (ms) on a scene clock like the scene's, and returns the arc's end, the preview and the ship of the last one. */
	const play = (frames: readonly number[]) => {
		const played = new ShipRoute();
		const pace = new WallPace(0);
		let seconds = 0;
		for (const now of frames) {
			seconds += pace.step(now, 1);
			scene = seconds;
			played.place(ship, world, 0, PLANET_TRIP, { dt: 0, now, rate: 1, scene });
		}
		return { end: drawn(played).positions.at(-1)!, preview: played.preview.position.clone(), ship: ship.group.position.clone() };
	};

	test('a tab hidden for a long while changes nothing: the arc, its preview and the ship are those of a loop that never stopped', () => {
		const steady = play(Array.from({ length: 401 }, (_, i) => i * 1000));
		const paused = play([0, 1000, 399_000, 400_000]);
		expect(steady.end.distanceTo(paused.end)).toBeLessThan(1e-3);
		expect(steady.preview.distanceTo(paused.preview)).toBeLessThan(1e-6);
		expect(steady.ship.distanceTo(paused.ship)).toBeLessThan(1e-6);
	});

	test('the preview shows during the trip only', () => {
		place(200_000);
		expect(route.preview.visible).toBe(true);
		place(200_000, null);
		expect(route.preview.visible).toBe(false);
	});
});

describe('the end of a trip, whatever its kind', () => {
	const KINDS = [
		['two planets', 0, 1],
		['a planet and its moon', 0, 2],
		['a moon and its planet', 2, 0],
		['two moons of a planet', 2, 3],
		['a moon and another planet', 2, 1],
	] as const;

	test.each(KINDS)('%s: the dashed arc ends on the preview, and the ship lands on it at arrivesAt', (_, from, to) => {
		const trip: GalaxyTrip = { arrivesAt: 120_000, departedAt: 0, from, to };
		for (const now of [0, 30_000, 90_000]) {
			place(now, trip);
			expect(drawn().positions.at(-1)!.distanceTo(route.preview.position)).toBeLessThan(1e-3);
		}
		place(trip.arrivesAt, trip);
		expect(drawn().positions.at(-1)!.distanceTo(route.preview.position)).toBeLessThan(1e-3);
		expect(ship.group.position.distanceTo(route.preview.position)).toBeLessThan(1e-6);
		expect(ship.group.position.distanceTo(spotAt(to, 120))).toBeLessThan(1e-6);
	});
});

describe('a trip between two moons of a planet', () => {
	test('the arc circles the planet, which moves meanwhile, and the ship stops on the moon where it will be', () => {
		for (let now = 0; now <= MOON_TRIP.arrivesAt; now += 2000) {
			place(now, MOON_TRIP);
			expect(ship.group.position.distanceTo(positionAt(0, scene, new Vector3()))).toBeGreaterThan(5);
		}
		expect(ship.group.position.distanceTo(spotAt(3, 60))).toBeLessThan(1e-6);
		route = new ShipRoute();
		place(0, MOON_TRIP);
		expect(ship.group.position.distanceTo(spotAt(2, 0))).toBeLessThan(1e-6);
	});
});

describe('trips in a generated system, whose orbits are inclined', () => {
	const generated = Object.values(STARS_BY_ID)
		.map(star => generateSystem(star))
		.find(({ bodies }) => bodies.some(({ parent }) => parent !== null))!;
	const renderer = { readRenderTargetPixelsAsync: async () => {}, render: () => {}, setRenderTarget: () => {} } as unknown as WebGPURenderer;

	test('between any two bodies, the ship leaves from the departure spot and lands on the arrival spot, the arc ending on the preview', () => {
		const system = new SystemBodies(new Scene(), generated, new BakeQueue(renderer, generated.bodies), 5, [], []);
		const flown = new ShipRoute();
		const body = { group: new Group() };
		const at = (index: number, time: number) => parkingSpot(system.positionAt(index, time, new Vector3()), system.looks[index].radius, new Vector3());
		const clock = (now: number) => ({ dt: 1 / 60, now, rate: 1, scene: now / 1000 });
		for (const from of generated.bodies) {
			for (const to of generated.bodies) {
				if (from.index === to.index) continue;
				const trip: GalaxyTrip = { arrivesAt: 90_000, departedAt: 0, from: from.index, to: to.index };
				flown.place(body, system, from.index, null, clock(0));
				for (const now of [0, 30_000, 90_000]) {
					system.place(now / 1000);
					flown.place(body, system, from.index, trip, clock(now));
					expect(Number.isFinite(body.group.position.x + body.group.position.y + body.group.position.z), `${from.name} to ${to.name}`).toBe(true);
					/** Around a planet the arc rides with it, so its end is on the arrival spot only once the trip is over. */
					if (system.centerOf(from.index, to.index) === null || now === trip.arrivesAt) expect(flown.preview.position.distanceTo(at(to.index, 90)), `${from.name} to ${to.name} at ${now}`).toBeLessThan(1e-3);
				}
				expect(body.group.position.distanceTo(at(to.index, 90)), `${from.name} to ${to.name}`).toBeLessThan(1e-6);
			}
		}
	});
});

describe('the ship\'s heading', () => {
	const frame = (to: ShipRoute, group: Group, trip: GalaxyTrip | null, dt: number) => to.place({ group }, world, 2, trip, { dt, now: 1000, rate: 1, scene: 1 });

	test('the first placement takes the heading at once, the next ones turn toward it without a snap', () => {
		const fresh = { group: new Group() };
		frame(new ShipRoute(), fresh.group, MOON_TRIP, 0);
		const target = fresh.group.quaternion.clone();
		expect(target.angleTo(new Quaternion())).toBeGreaterThan(0.01);

		frame(route, ship.group, null, 0);
		const gap = ship.group.quaternion.angleTo(target);
		expect(gap).toBeGreaterThan(0.05);
		frame(route, ship.group, MOON_TRIP, 0.1);
		expect(ship.group.quaternion.angleTo(target)).toBeLessThan(gap);
		expect(ship.group.quaternion.angleTo(target)).toBeGreaterThan(gap / 2);
		for (let i = 0; i < 40; i++) frame(route, ship.group, MOON_TRIP, 0.1);
		expect(ship.group.quaternion.angleTo(target)).toBeLessThan(0.01);
	});

	test('a heading that jumps (the end of a trip) is turned toward from a standstill: the turn speeds up before it slows down', () => {
		for (let i = 0; i < 120; i++) frame(route, ship.group, null, 1 / 60);
		const steps: number[] = [];
		let before = ship.group.quaternion.clone();
		for (let i = 0; i < 180; i++) {
			frame(route, ship.group, MOON_TRIP, 1 / 60);
			steps.push(before.angleTo(ship.group.quaternion));
			before = ship.group.quaternion.clone();
		}
		const peak = Math.max(...steps);
		expect(peak).toBeGreaterThan(0);
		expect(steps[0]).toBeLessThan(peak * 0.2);
		expect(steps.indexOf(peak)).toBeGreaterThan(5);
		expect(steps.at(-1)).toBeLessThan(peak * 0.05);
	});

	test('along a trip the heading turns every frame by about the same angle, never in bursts', () => {
		/** 60 Hz frames over a moon trip: the arc circles the planet, so the heading has a constant rate of turn to follow. */
		const trip: GalaxyTrip = { arrivesAt: 600_000, departedAt: 0, from: 2, to: 3 };
		const steps: number[] = [];
		let before: Quaternion | null = null;
		for (let now = 0; now <= 120_000; now += 1000 / 60) {
			scene = now / 1000;
			route.place(ship, world, 2, trip, { dt: 1 / 60, now, rate: 1, scene });
			if (before && now > 20_000) steps.push(before.angleTo(ship.group.quaternion));
			before = ship.group.quaternion.clone();
		}
		const average = steps.reduce((sum, step) => sum + step, 0) / steps.length;
		expect(average).toBeGreaterThan(0);
		expect(Math.max(...steps)).toBeLessThan(average * 1.5);
		expect(Math.min(...steps)).toBeGreaterThan(average * 0.5);
	});
});
