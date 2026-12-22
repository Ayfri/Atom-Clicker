import { vec3 } from 'three/tsl';
import { Color, MathUtils, Vector3 } from 'three/webgpu';
import { orbitOf, poleOf, sceneRadius, STAR_CLEARANCE } from '#data/systemLayout.js';
import type { GeneratedBody, GeneratedSystem, WorldArchetype } from '#data/systems.js';
import { type BodyLook, globe, type GlobeOptions } from '../bodies.js';
import { eclipse } from '../shading.js';
import { EARTH_DAY, EARTH_RADIUS, SUN_RADIUS } from '../space.js';
import { type Palette, worldParams } from './palettes.js';

const MOON_SEGMENTS = 48;

/**
 * Hand-picked 3000 to 10000 K blackbody colors with the Sun white,
 * the outer stops scale the nearest one by a Planck ratio through CIE 1931 (Wyman et al. 2013).
 */
const STAR_TINTS = [
	[2700, '#ffa65b'],
	[3000, '#ffb070'],
	[4000, '#ffd0a0'],
	[5000, '#ffe8d0'],
	[5772, '#ffffff'],
	[7000, '#e6ecff'],
	[10000, '#c8d6ff'],
	[12000, '#bccdff'],
	[15000, '#b1c6ff'],
	[20000, '#a7bfff'],
	[25000, '#a2bbff'],
] as const;
/** A white dwarf or a neutron star is drawn at least the size of the scene's Earth, about a white dwarf's real size, so it stays a visible disc. */
const LEAST_STAR_RADIUS = EARTH_RADIUS;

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

/** Planets are drawn about 9 times too big next to their star, so a giant stays under this share of its star's radius... */
const GIANT_SHARE = 0.6;
/** ...but over the biggest rocky world and well over its own moons. */
const OVER_WORLDS = 1.3;
const OVER_MOONS = 2.5;

/** Scene radius a body is drawn at. Only giants are drawn smaller, and never around a white dwarf or a neutron star, which they really dwarf. */
function drawnRadius(body: GeneratedBody, system: GeneratedSystem) {
	const radius = sceneRadius(body);
	if (body.archetype !== 'gas' || SUN_RADIUS * system.star.radius < LEAST_STAR_RADIUS) return radius;
	const floors = system.bodies.map(other => (other.parent === body.index ? OVER_MOONS : other.kind === 'planet' && other.archetype !== 'gas' ? OVER_WORLDS : 0) * sceneRadius(other));
	return Math.min(radius, Math.max(GIANT_SHARE * starRadius(system), ...floors));
}

/** The bodies whose shadow falls on `body`: a giant gets its moons', a moon its planet's and its sibling's. At most two, so the shader stays small. */
export function occludersOf(body: GeneratedBody, system: GeneratedSystem) {
	const planet = body.parent ?? body.index;
	return system.bodies
		.filter(other => other.index !== body.index && (other.parent === planet || (body.parent !== null && other.index === planet)))
		.map(other => ({ id: other.id, radius: drawnRadius(other, system) }));
}

/** A generated body in the scene's scale, its orbit from `orbitOf`. */
export function lookOf(body: GeneratedBody, system: GeneratedSystem): BodyLook {
	const { archetype, orbit, seed } = body;
	const occluders = occludersOf(body, system);
	const finish: GlobeOptions = { ...finishOf(archetype, worldParams(archetype, seed).colors), ...(occluders.length ? { shade: vec3(eclipse(occluders)) } : {}) };
	const radius = drawnRadius(body, system);
	if (body.parent !== null) return { build: globe({ ...finish, segments: MOON_SEGMENTS }), ...orbitOf(system, body), radius, spin: 'locked' };
	const gas = archetype === 'gas';
	const { pole, spin } = poleOf(body);
	return {
		build: globe(finish),
		days: orbit.period,
		...orbitOf(system, body),
		pole: new Vector3(...pole),
		radius,
		spin: EARTH_DAY * (gas ? 0.38 + 0.1 * spin : 0.6 + 1.4 * spin),
	};
}

/** Color of a star at `temperature` kelvins, clamped to the table. A missing temperature (only EZ Aquarii) takes the coolest tint. */
export function starTint(temperature = 0) {
	const kelvins = MathUtils.clamp(temperature, STAR_TINTS[0][0], STAR_TINTS.at(-1)![0]);
	const upper = Math.max(1, STAR_TINTS.findIndex(([at]) => at >= kelvins));
	const [[lowKelvins, lowTint], [highKelvins, highTint]] = [STAR_TINTS[upper - 1], STAR_TINTS[upper]];
	return `#${new Color(lowTint).lerp(new Color(highTint), (kelvins - lowKelvins) / (highKelvins - lowKelvins)).getHexString()}`;
}

/** Scene distance from the star to the nearest (`side` -1) or farthest (1) point a body's center comes to: a moon swings by its orbit around its planet. */
function swingOf(system: GeneratedSystem, body: GeneratedBody, side: -1 | 1): number {
	const { distance, eccentricity = 0 } = orbitOf(system, body);
	return body.parent === null ? distance * (1 + side * eccentricity) : swingOf(system, system.bodies[body.parent], side) + side * distance;
}

/** How near the star any body comes, its own radius off. */
export const clearanceOf = (system: GeneratedSystem) => Math.min(...system.bodies.map(body => swingOf(system, body, -1) - sceneRadius(body)));

/** The farthest point of any orbit from the star, comets and the outer belt included. */
export const extentOf = (system: GeneratedSystem) => Math.max(...system.bodies.map(body => swingOf(system, body, 1)));

/** The drawn star stays under this share of the overview's widest framing (1.8 times the outermost planet's aphelion)... */
const OVERVIEW_SHARE = 0.038;
/** ...and this many of its radii away from the colony's planet, or it would fill the colony's sky. */
const COLONY_SKY = 4.2;

/**
 * Radius of a star's disc in the Sun's scale: true radius, except giants and compact systems are drawn smaller.
 * A tiny star raised to `LEAST_STAR_RADIUS` stays inside the clearance.
 */
function starRadius(system: GeneratedSystem) {
	const planets = system.bodies.flatMap(body => (body.kind === 'planet' ? [orbitOf(system, body)] : []));
	const reach = 1.8 * Math.max(...planets.map(({ distance, eccentricity = 0 }) => distance * (1 + eccentricity)));
	const colony = system.bodies[system.colony];
	const sky = orbitOf(system, system.bodies[colony.parent ?? colony.index]).distance / COLONY_SKY;
	return Math.min(Math.max(SUN_RADIUS * system.star.radius, LEAST_STAR_RADIUS), clearanceOf(system) / STAR_CLEARANCE, reach * OVERVIEW_SHARE, sky);
}

export const starLook = (system: GeneratedSystem) => ({ radius: starRadius(system), tint: starTint(system.star.temperature) });
