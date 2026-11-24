import { vec3 } from 'three/tsl';
import { Color, MathUtils, Vector3 } from 'three/webgpu';
import type { NearbyStar } from '#data/stars.js';
import { AU_PER_EARTH_RADIUS, type BodyKind, type GeneratedBody, type GeneratedSystem, type WorldArchetype } from '#data/systems.js';
import { createRandom } from '#helpers/random.js';
import { type BodyLook, globe, type GlobeOptions, JOVIAN_SPREAD } from '../bodies.js';
import { eclipse } from '../shading.js';
import { EARTH_DAY, EARTH_ORBIT, EARTH_RADIUS, EARTH_YEAR, SUN_RADIUS, TURN } from '../space.js';
import { type Palette, worldParams } from './palettes.js';

/** Seconds per day of a moon's orbit: the pace of Io, whose 1.769 days last 24 s in the scene. */
const MOON_SECONDS_PER_DAY = 24 / 1.769;
const MOON_SEGMENTS = 48;
const SOLAR_DAYS_PER_YEAR = 365.25;
/** Planets keep this many star radii (plus their own) clear of the star, moons this many planet radii clear of theirs. */
const STAR_CLEARANCE = 1.5;
const MOON_CLEARANCE = 1.2;
/** Every fit leaves this much room, so the strict clearances never sit on a boundary. */
const MARGIN = 1.05;

/**
 * Range in degrees of a body's orbit inclination, from the ecliptic for what circles the star and from the planet's equator for a moon. Only
 * the scene draws them: the data has no inclination. Planets and moons stay nearly flat like the Solar System's, asteroids spread a little
 * more and a comet comes in steeply, the way long-period ones do.
 */
export const INCLINATION_DEGREES = { asteroid: [0, 8], belt: [0, 5], comet: [5, 25], moon: [0, 3], planet: [0, 4] } as const satisfies Record<BodyKind, readonly [number, number]>;

/** Star colors by effective temperature in kelvins, the Sun white, cool stars orange and hot ones blue. */
const STAR_TINTS = [
	[3000, '#ffb070'],
	[4000, '#ffd0a0'],
	[5000, '#ffe8d0'],
	[5772, '#ffffff'],
	[7000, '#e6ecff'],
	[10000, '#c8d6ff'],
] as const;

/** The finish of each archetype: haze and rim in the colors of its air, a gas giant bulges and darkens toward its limb. */
export function finishOf(archetype: WorldArchetype, [, , third]: Palette): GlobeOptions {
	switch (archetype) {
		case 'desert':
			return { haze: [third, 0.03, 0.35], rim: [third, '#3e2a52', 0.4] };
		case 'gas':
			return { flattening: 0.06, limb: 0.35, rim: [third, '#3e2a52', 0.25], segments: 96 };
		case 'ice':
			return { rim: ['#ffffff', '#26356e', 0.15] };
		case 'lava':
			return { rim: ['#ff9a5a', '#3e2a52', 0.3] };
		case 'ocean':
			return { haze: ['#8fc3ff', 0.04, 0.6], rim: ['#9fd0ff', '#26356e', 0.45] };
		case 'rocky':
			return {};
	}
}

interface Layout {
	/** AU of each planet, by body index: the planets come first, so a planet's index is its place in the list. */
	au: number[];
	/** Scene distance of each planet, by body index. */
	distances: number[];
	/** Factor on the moons' real distances in planet radii, by planet index. */
	spreads: number[];
}

const layouts = new WeakMap<GeneratedSystem, Layout>();

const sceneRadius = ({ radius }: GeneratedBody) => radius * EARTH_RADIUS;
/** A moon's scene distance from its planet at a spread of 1: its real distance in planet radii. */
const reach = ({ orbit }: GeneratedBody) => (orbit.distance / AU_PER_EARTH_RADIUS) * EARTH_RADIUS;

/**
 * Planets at their real AU, pushed out where the scene's oversized bodies would meet: a small star's planets sit a fraction of the star's
 * own radius from it, and its giant's moons sweep across the inner planets. In three passes:
 * 1. each planet sits at `sqrt(AU² + clearance²)`, the clearance keeping it and its closest point out of the star: it moves a Sun-like
 *    system's inner planets and nothing past them. Planets also keep a gap of their own radii.
 * 2. each moon system takes the Galilean spread, or less where half the gap to its neighbors (the whole way to the star for the innermost)
 *    can't hold it, never below the spread that keeps its innermost moon clear of the planet.
 * 3. the planets are pushed out where even that spread doesn't fit, so every moon system lies within half the gap to its neighbors.
 * The planets keep their order, and a moon's distance only scales with its real one. Belts, asteroids and comets are placed after it, see
 * `sceneDistanceOf`.
 */
function layoutOf(system: GeneratedSystem): Layout {
	const cached = layouts.get(system);
	if (cached) return cached;
	const starReach = STAR_CLEARANCE * SUN_RADIUS * system.star.radius;
	const planets = system.bodies.filter(body => body.kind === 'planet');
	const moons = planets.map(planet => system.bodies.filter(body => body.parent === planet.index));
	const radii = planets.map(sceneRadius);
	/** Where the farthest moon ends, from its planet. */
	const extent = (i: number, spread: number) => Math.max(0, ...moons[i].map(moon => reach(moon) * spread + sceneRadius(moon)));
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
		const fits = Math.min(...moons[i].map(moon => (budget - sceneRadius(moon)) / reach(moon)));
		const least = MARGIN * Math.max(...moons[i].map(moon => (MOON_CLEARANCE * radii[i] + sceneRadius(moon)) / reach(moon)));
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

/**
 * Scene distance of a place `au` from the star, for what `layoutOf` doesn't place: it runs through the planets' own distances, in a straight
 * line between neighbours (from the star's clearance to the first planet), so a belt between two planets lies between them in the scene too.
 * Past the last planet it grows in proportion to the AU, so it keeps increasing and is never NaN.
 */
export function sceneDistanceOf(system: GeneratedSystem, au: number) {
	const { au: orbits, distances } = layoutOf(system);
	const next = orbits.findIndex(orbit => orbit >= au);
	if (next < 0) return distances.at(-1)! * (au / orbits.at(-1)!);
	const [from, start] = next === 0 ? [0, STAR_CLEARANCE * SUN_RADIUS * system.star.radius] : [orbits[next - 1], distances[next - 1]];
	return start + ((au - from) / (orbits[next] - from)) * (distances[next] - start);
}

/**
 * The bodies whose shadow falls on `body`: a giant gets its moons', a moon its planet's and its sibling's, any other planet none. Moons
 * orbit giants only and a giant has one or two (`generateSystem`), so a body has at most two occluders and its shader stays small.
 */
export function occludersOf(body: GeneratedBody, system: GeneratedSystem) {
	const planet = body.parent ?? body.index;
	return system.bodies
		.filter(other => other.index !== body.index && (other.parent === planet || (body.parent !== null && other.index === planet)))
		.map(other => ({ id: other.id, radius: sceneRadius(other) }));
}

/**
 * A generated body in the scene's own scale: planets at their real AU and size against the Earth's, so they are as oversized against
 * their orbits as the Solar System's, laid out by `layoutOf`. Moons keep their real distance in planet radii, spread like the Galilean moons.
 * Belts, asteroids and comets orbit the star at `sceneDistanceOf` their AU.
 */
export function lookOf(body: GeneratedBody, system: GeneratedSystem): BodyLook {
	const { archetype, orbit, seed } = body;
	const occluders = occludersOf(body, system);
	const finish: GlobeOptions = { ...finishOf(archetype, worldParams(archetype, seed).colors), ...(occluders.length ? { shade: vec3(eclipse(occluders)) } : {}) };
	const radius = sceneRadius(body);
	/** A stream apart from the surface's, which starts at `seed`. */
	const random = createRandom(seed + 1);
	/** Drawn after the rest of the stream's numbers, so giving the orbits an inclination moved none of them. */
	const plane = () => {
		const [low, high] = INCLINATION_DEGREES[body.kind];
		return { inclination: MathUtils.degToRad(low + (high - low) * random()), node: random() * TURN };
	};
	if (body.parent !== null)
		return {
			build: globe({ ...finish, segments: MOON_SEGMENTS }),
			distance: reach(body) * layoutOf(system).spreads[body.parent],
			...plane(),
			period: orbit.period * MOON_SECONDS_PER_DAY,
			phase: orbit.phase * TURN,
			radius,
			spin: 'locked',
		};
	const gas = archetype === 'gas';
	const perihelion = random() * TURN;
	const tilt = MathUtils.degToRad(random() * (gas ? 30 : 25));
	const azimuth = random() * TURN;
	const spin = random();
	const { inclination, node } = plane();
	return {
		build: globe(finish),
		days: orbit.period,
		distance: body.kind === 'planet' ? layoutOf(system).distances[body.index] : sceneDistanceOf(system, orbit.distance),
		eccentricity: orbit.eccentricity,
		inclination,
		node,
		period: (EARTH_YEAR * orbit.period) / SOLAR_DAYS_PER_YEAR,
		perihelion,
		phase: orbit.phase * TURN,
		pole: new Vector3(Math.sin(tilt) * Math.cos(azimuth), Math.cos(tilt), Math.sin(tilt) * Math.sin(azimuth)),
		radius,
		spin: EARTH_DAY * (gas ? 0.38 + 0.1 * spin : 0.6 + 1.4 * spin),
	};
}

/**
 * Radius and color of a star's disc in the Sun's own scale, the tint blends between the table's colors by temperature. A missing
 * temperature (only EZ Aquarii, an M5 dwarf) takes the coolest tint.
 */
export function starLook({ radius, temperature = 0 }: NearbyStar) {
	const kelvins = MathUtils.clamp(temperature, STAR_TINTS[0][0], STAR_TINTS.at(-1)![0]);
	const upper = Math.max(1, STAR_TINTS.findIndex(([at]) => at >= kelvins));
	const [[lowKelvins, lowTint], [highKelvins, highTint]] = [STAR_TINTS[upper - 1], STAR_TINTS[upper]];
	const mixed = new Color(lowTint).lerp(new Color(highTint), (kelvins - lowKelvins) / (highKelvins - lowKelvins));
	return { radius: SUN_RADIUS * radius, tint: `#${mixed.getHexString()}` };
}
