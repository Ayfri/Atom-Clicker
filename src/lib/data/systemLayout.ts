import { AU_PER_EARTH_RADIUS, type GeneratedBody, type GeneratedSystem, orbitAnglesOf } from '#data/systems.js';
import { EARTH_ORBIT, EARTH_RADIUS, EARTH_YEAR, JOVIAN_SPREAD, type Orbit, orbitPoint, sceneTime, SUN_RADIUS, trueAnomaly, TURN, wrap } from '#helpers/kepler.js';
import { createRandom } from '#helpers/random.js';

/** Seconds per day of a moon's orbit: the pace of Io, whose 1.769 days last 24 s in the scene. */
const MOON_SECONDS_PER_DAY = 24 / 1.769;
const SOLAR_DAYS_PER_YEAR = 365.25;
/** Planets keep this many star radii (plus their own) clear of the star, moons this many planet radii clear of theirs. */
export const STAR_CLEARANCE = 1.5;
const MOON_CLEARANCE = 1.2;
/** Every fit leaves this much room, so the strict clearances never sit on a boundary. */
const MARGIN = 1.05;

interface Layout {
	/** AU of each planet by body index: the planets come first, so a planet's index is its place in the list. */
	au: number[];
	distances: number[];
	/** Factor on the moons' real distances in planet radii, by planet index. */
	spreads: number[];
}

class Point {
	x = 0;
	y = 0;
	z = 0;

	set(x: number, y: number, z: number) {
		this.x = x;
		this.y = y;
		this.z = z;
		return this;
	}
}

const layouts = new WeakMap<GeneratedSystem, Layout>();
/** The game asks for the same few views every tick, and a forged save could ask for endless ones. */
const views = new Map<string, { bearing: number; range: number }>();
const VIEW_MEMO = 512;

export const sceneRadius = ({ radius }: GeneratedBody) => radius * EARTH_RADIUS;
const reachOf = ({ orbit }: GeneratedBody) => (orbit.distance / AU_PER_EARTH_RADIUS) * EARTH_RADIUS;

/**
 * Planets at their real AU, pushed out where the scene's oversized bodies would meet: a small star's planets sit a fraction of its radius
 * from it, and a giant's moons sweep across the inner planets. In three passes:
 * 1. each planet sits at `sqrt(AU² + clearance²)`, the clearance keeping it and its closest point out of the star, with a gap of its radii.
 * 2. each moon system takes the Galilean spread, or less where half the gap to its neighbors (the whole way to the star for the innermost)
 *    can't hold it, never below the spread that keeps its innermost moon clear of the planet.
 * 3. the planets are pushed out where even that spread doesn't fit.
 * The planets keep their order. Belts, asteroids and comets are placed after it, see `sceneDistanceOf`.
 */
function layoutOf(system: GeneratedSystem): Layout {
	const cached = layouts.get(system);
	if (cached) return cached;
	const starReach = STAR_CLEARANCE * SUN_RADIUS * system.star.radius;
	const planets = system.bodies.filter(body => body.kind === 'planet');
	const moons = planets.map(planet => system.bodies.filter(body => body.parent === planet.index));
	const radii = planets.map(sceneRadius);
	const extent = (i: number, spread: number) => Math.max(0, ...moons[i].map(moon => reachOf(moon) * spread + sceneRadius(moon)));
	const base = planets.map(() => 0);
	planets.forEach(({ orbit }, i) => {
		const clearance = (starReach + radii[i]) / (1 - orbit.eccentricity);
		const natural = Math.hypot(orbit.distance * EARTH_ORBIT, clearance);
		base[i] = i === 0 ? natural : Math.max(natural, base[i - 1] + 2 * MARGIN * Math.max(radii[i - 1], radii[i]));
	});
	const spreads = planets.map((_, i) => {
		if (!moons[i].length) return JOVIAN_SPREAD;
		const inner = i === 0 ? base[0] - starReach : (base[i] - base[i - 1]) / 2;
		const outer = i === planets.length - 1 ? Infinity : (base[i + 1] - base[i]) / 2;
		const budget = Math.min(inner, outer) / MARGIN;
		const fits = Math.min(...moons[i].map(moon => (budget - sceneRadius(moon)) / reachOf(moon)));
		const least = MARGIN * Math.max(...moons[i].map(moon => (MOON_CLEARANCE * radii[i] + sceneRadius(moon)) / reachOf(moon)));
		return Math.max(least, Math.min(JOVIAN_SPREAD, fits));
	});
	const room = planets.map((_, i) => Math.max(radii[i], extent(i, spreads[i])));
	const distances = planets.map(() => 0);
	planets.forEach(({ orbit }, i) => {
		distances[i] =
			i === 0
				? Math.max(base[0], (starReach + MARGIN * room[0]) / (1 - orbit.eccentricity))
				: Math.max(base[i], distances[i - 1] + 2 * MARGIN * Math.max(room[i - 1], room[i]));
	});
	const layout = { au: planets.map(({ orbit }) => orbit.distance), distances, spreads };
	layouts.set(system, layout);
	return layout;
}

/** Scene distance of a place `au` from the star, for what `layoutOf` doesn't place: linear between the planets' own distances, proportional to the AU past the last. */
export function sceneDistanceOf(system: GeneratedSystem, au: number) {
	const { au: orbits, distances } = layoutOf(system);
	const next = orbits.findIndex(orbit => orbit >= au);
	if (next < 0) return distances.at(-1)! * (au / orbits.at(-1)!);
	const [from, start] = next === 0 ? [0, STAR_CLEARANCE * SUN_RADIUS * system.star.radius] : [orbits[next - 1], distances[next - 1]];
	return start + ((au - from) / (orbits[next] - from)) * (distances[next] - start);
}

/** A moon's orbit is around its giant's equator, every other body's around the star. */
export function orbitOf(system: GeneratedSystem, body: GeneratedBody): Orbit {
	const { orbit, parent } = body;
	const { inclination, node, perihelion } = orbitAnglesOf(body);
	if (parent !== null)
		return { distance: reachOf(body) * layoutOf(system).spreads[parent], inclination, node, period: orbit.period * MOON_SECONDS_PER_DAY, phase: orbit.phase * TURN };
	return {
		distance: body.kind === 'planet' ? layoutOf(system).distances[body.index] : sceneDistanceOf(system, orbit.distance),
		eccentricity: orbit.eccentricity,
		inclination,
		node,
		period: (EARTH_YEAR * orbit.period) / SOLAR_DAYS_PER_YEAR,
		perihelion,
		phase: orbit.phase * TURN,
	};
}

/** The spin axis and the spin draw, the 3 draws `orbitAnglesOf` skips. A giant's pole is the axis of its moons' orbits. */
export function poleOf({ archetype, seed }: Pick<GeneratedBody, 'archetype' | 'seed'>) {
	const random = createRandom(seed + 1);
	random();
	const tilt = (random() * (archetype === 'gas' ? 30 : 25) * Math.PI) / 180;
	const azimuth = random() * TURN;
	const spin = random();
	return { pole: [Math.sin(tilt) * Math.cos(azimuth), Math.cos(tilt), Math.sin(tilt) * Math.sin(azimuth)] as const, spin };
}

/** Where `Body.place` puts the body at wall time `at` (ms), at scene pace 1. */
function positionAt(system: GeneratedSystem, index: number, at: number, out: Point): Point {
	const body = system.bodies[index];
	const orbit = orbitOf(system, body);
	orbitPoint(orbit, trueAnomaly(orbit, orbit.phase + (sceneTime(at, 1) / orbit.period) * TURN), out);
	if (body.parent === null) return out;
	/** The giant's equator is the moon orbit's reference plane: turn the scene's up axis onto the giant's pole (Rodrigues' rotation). */
	const [px, cos, pz] = poleOf(system.bodies[body.parent]).pole;
	const sin = Math.hypot(px, pz);
	if (sin > 0) {
		const [kx, kz] = [pz / sin, -px / sin];
		const along = kx * out.x + kz * out.z;
		out.set(
			out.x * cos - kz * out.y * sin + kx * along * (1 - cos),
			(kz * out.x - kx * out.z) * sin + out.y * cos,
			out.z * cos + kx * out.y * sin + kz * along * (1 - cos),
		);
	}
	const giant = positionAt(system, body.parent, at, new Point());
	return out.set(out.x + giant.x, out.y + giant.y, out.z + giant.z);
}

function viewOf(system: GeneratedSystem, index: number, at: number) {
	const key = `${system.star.id}:${index}:${at}`;
	let view = views.get(key);
	if (view === undefined) {
		const from = positionAt(system, system.colony, at, new Point());
		const to = positionAt(system, index, at, new Point());
		view = { bearing: wrap(Math.atan2(from.z - to.z, to.x - from.x), TURN), range: Math.hypot(to.x - from.x, to.z - from.z) };
		if (views.size >= VIEW_MEMO) views.clear();
		views.set(key, view);
	}
	return view;
}

/**
 * Azimuth in [0, 2π) of the body around the vertical axis as seen from the colony world at wall time `at` (ms), counterclockwise from the +x
 * axis. A scene at another pace draws the bodies elsewhere, the beam and the streaks keep this bearing.
 * @see Scanner
 */
export const bearingAt = (system: GeneratedSystem, index: number, at: number) => viewOf(system, index, at).bearing;

/** Distance in scene units from the colony world to the body, flat on the system's plane, at wall time `at` (ms). */
export const rangeAt = (system: GeneratedSystem, index: number, at: number) => viewOf(system, index, at).range;
