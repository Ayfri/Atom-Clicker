import type { GeneratedBody, WorldArchetype } from '#data/systems.js';
import { createRandom } from '#helpers/random.js';

/** Light, dark and a third color whose role depends on the archetype, see `PALETTES`. */
export type Palette = readonly [string, string, string];

export interface WorldParams {
	colors: Palette;
	/** The two numbers each archetype reads, ranges in `KNOBS`. */
	knobs: readonly [number, number];
	/** Moves every noise, so two worlds of a palette differ. */
	offset: readonly [number, number, number];
}

/**
 * The colors and numbers of a world live apart from the shaders that bake them, so the HUD reads them without pulling Three.js into the
 * main bundle.
 *
 * Five palettes per archetype, picked by the seed. The third color is the province, pale bands, highland, cracks, high ground or lava.
 */
export const PALETTES: Record<WorldArchetype, readonly Palette[]> = {
	desert: [
		['#8a5a32', '#c98f55', '#efd2a2'],
		['#7a3a22', '#b8613f', '#e0a27a'],
		['#9c8d78', '#cdbf9f', '#f1ead6'],
		['#5d5750', '#8f877b', '#c9c1b2'],
		['#8c6a2a', '#c9a24a', '#ecd98f'],
	],
	gas: [
		['#d9b27c', '#a8693c', '#f4e6c8'],
		['#8fc3ea', '#3f7fc4', '#d7eefc'],
		['#e3a9b6', '#a65a78', '#f7dcd9'],
		['#9fe0cf', '#2f8f86', '#e2fbf2'],
		['#e0c48e', '#b58a4e', '#f2e3c0'],
	],
	ice: [
		['#c8dcee', '#eef5fb', '#7f9fbf'],
		['#d3d6dc', '#bfc4cc', '#b48e7b'],
		['#b9bec6', '#e1e4e8', '#6f7681'],
		['#a9d6e0', '#e4f6f8', '#4f8796'],
		['#d9c2bd', '#f2e6e2', '#9a6f6a'],
	],
	lava: [
		['#120b0a', '#3a2420', '#ff8a2a'],
		['#1a1212', '#4a2a22', '#ff5a1f'],
		['#1c1a10', '#3d3a22', '#ffd04a'],
		['#202024', '#4a4a50', '#ff7a3a'],
		['#0f1220', '#2a3048', '#7ad0ff'],
	],
	ocean: [
		['#17427f', '#4d9a45', '#c9a86a'],
		['#0f4a5c', '#5c8f4a', '#a89870'],
		['#1d2f6b', '#6a4f8f', '#b9a6c9'],
		['#1b3f73', '#9a7a3e', '#d8c49a'],
		['#123a66', '#8a3f36', '#c79a74'],
	],
	rocky: [
		['#a39a90', '#7b736b', '#c2b8a8'],
		['#b07a5a', '#7d4f38', '#d1a27c'],
		['#b59a76', '#8a7458', '#cbb48c'],
		['#8e949c', '#5f646b', '#b4b9bf'],
		['#6f675e', '#4a443e', '#9a8f80'],
	],
};

/** Range of knob A then knob B per archetype: craters and highlands, bands and turbulence, sea level and clouds, cracks and their strength, dunes and bleached poles, lava cracks and lakes. */
const KNOBS: Record<WorldArchetype, readonly [readonly [number, number], readonly [number, number]]> = {
	desert: [
		[18, 40],
		[0, 0.6],
	],
	gas: [
		[6, 14],
		[0.1, 0.35],
	],
	ice: [
		[3, 7],
		[0.35, 0.8],
	],
	lava: [
		[0.04, 0.1],
		[0, 1],
	],
	ocean: [
		[-0.05, 0.2],
		[0.05, 0.35],
	],
	rocky: [
		[4, 9],
		[0.15, 0.5],
	],
};

/** Palette `seed % palettes.length`, then the offset and the knobs from the seed's own stream. */
export function worldParams(archetype: WorldArchetype, seed: number): WorldParams {
	const palettes = PALETTES[archetype];
	const random = createRandom(seed);
	const offset = [random() * 64, random() * 64, random() * 64] as const;
	const [[lowA, highA], [lowB, highB]] = KNOBS[archetype];
	return { colors: palettes[seed % palettes.length], knobs: [lowA + random() * (highA - lowA), lowB + random() * (highB - lowB)], offset };
}

/** The body's own palette color for its orbit line, its dot and its name, the lava palettes start on black crust so theirs is the glow. */
export const tintOf = ({ archetype, seed }: GeneratedBody) => {
	const [first, , third] = worldParams(archetype, seed).colors;
	return archetype === 'lava' ? third : first;
};
