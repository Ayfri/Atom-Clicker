import { vec3 } from 'three/tsl';
import { Color, MathUtils, Vector3 } from 'three/webgpu';
import type { NearbyStar } from '#data/stars.js';
import { orbitOf, poleOf, sceneRadius } from '#data/systemLayout.js';
import type { GeneratedBody, GeneratedSystem, WorldArchetype } from '#data/systems.js';
import { type BodyLook, globe, type GlobeOptions } from '../bodies.js';
import { eclipse } from '../shading.js';
import { EARTH_DAY, SUN_RADIUS } from '../space.js';
import { type Palette, worldParams } from './palettes.js';

const MOON_SEGMENTS = 48;

const STAR_TINTS = [
	[3000, '#ffb070'],
	[4000, '#ffd0a0'],
	[5000, '#ffe8d0'],
	[5772, '#ffffff'],
	[7000, '#e6ecff'],
	[10000, '#c8d6ff'],
] as const;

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

/** The bodies whose shadow falls on `body`: a giant gets its moons', a moon its planet's and its sibling's. At most two, so the shader stays small. */
export function occludersOf(body: GeneratedBody, system: GeneratedSystem) {
	const planet = body.parent ?? body.index;
	return system.bodies
		.filter(other => other.index !== body.index && (other.parent === planet || (body.parent !== null && other.index === planet)))
		.map(other => ({ id: other.id, radius: sceneRadius(other) }));
}

/** A generated body in the scene's scale, its orbit from `orbitOf`. */
export function lookOf(body: GeneratedBody, system: GeneratedSystem): BodyLook {
	const { archetype, orbit, seed } = body;
	const occluders = occludersOf(body, system);
	const finish: GlobeOptions = { ...finishOf(archetype, worldParams(archetype, seed).colors), ...(occluders.length ? { shade: vec3(eclipse(occluders)) } : {}) };
	const radius = sceneRadius(body);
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

/** Radius and color of a star's disc in the Sun's scale. A missing temperature (only EZ Aquarii) takes the coolest tint. */
export function starLook({ radius, temperature = 0 }: NearbyStar) {
	const kelvins = MathUtils.clamp(temperature, STAR_TINTS[0][0], STAR_TINTS.at(-1)![0]);
	const upper = Math.max(1, STAR_TINTS.findIndex(([at]) => at >= kelvins));
	const [[lowKelvins, lowTint], [highKelvins, highTint]] = [STAR_TINTS[upper - 1], STAR_TINTS[upper]];
	const mixed = new Color(lowTint).lerp(new Color(highTint), (kelvins - lowKelvins) / (highKelvins - lowKelvins));
	return { radius: SUN_RADIUS * radius, tint: `#${mixed.getHexString()}` };
}
