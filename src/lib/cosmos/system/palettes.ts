import type { GeneratedBody, WorldArchetype } from '#data/systems.js';
import { createRandom } from '#helpers/random.js';

/** Light, dark and a third color whose role depends on the archetype, see `PALETTES`. */
export type Palette = readonly [string, string, string];

export interface WorldParams {
	colors: Palette;
	/** The two numbers each archetype reads (ranges in `KNOBS`), then the strengths of its two optional features, 0 when the world has none. */
	knobs: readonly [number, number, number, number];
	/** Moves every noise, so two worlds of a palette differ. */
	offset: readonly [number, number, number];
}

/**
 * The colors and numbers of a world live apart from the shaders that bake them, so the HUD reads them without pulling Three.js into the
 * main bundle.
 *
 * Eight palettes per archetype, picked by the seed and then turned a little in hue and lightness, see `worldParams`. The third color is the
 * province, pale bands, highland, cracks, high ground or lava.
 */
export const PALETTES: Record<WorldArchetype, readonly Palette[]> = {
	desert: [
		['#8a5a32', '#c98f55', '#efd2a2'],
		['#7a3a22', '#b8613f', '#e0a27a'],
		['#9c8d78', '#cdbf9f', '#f1ead6'],
		['#5d5750', '#8f877b', '#c9c1b2'],
		['#8c6a2a', '#c9a24a', '#ecd98f'],
		['#9a3d2a', '#d27a4a', '#f0c79a'],
		['#6e6a3c', '#a39a5a', '#d9d3a0'],
		['#a8777a', '#d9a9a3', '#f6e1dc'],
	],
	gas: [
		['#d9b27c', '#a8693c', '#f4e6c8'],
		['#8fc3ea', '#3f7fc4', '#d7eefc'],
		['#e3a9b6', '#a65a78', '#f7dcd9'],
		['#9fe0cf', '#2f8f86', '#e2fbf2'],
		['#e0c48e', '#b58a4e', '#f2e3c0'],
		['#c9b0e8', '#6c58b4', '#efe6fb'],
		['#e8806a', '#a63f3a', '#f9cfc0'],
		['#b7c6a0', '#6d8a5b', '#e8f0d6'],
	],
	ice: [
		['#c8dcee', '#eef5fb', '#7f9fbf'],
		['#d3d6dc', '#bfc4cc', '#b48e7b'],
		['#b9bec6', '#e1e4e8', '#6f7681'],
		['#a9d6e0', '#e4f6f8', '#4f8796'],
		['#d9c2bd', '#f2e6e2', '#9a6f6a'],
		['#e2c9a4', '#f5ead6', '#a8825a'],
		['#bcd4c8', '#e5f2ea', '#5f8a76'],
		['#c8c0e0', '#ece8f6', '#7a6aa8'],
	],
	lava: [
		['#120b0a', '#3a2420', '#ff8a2a'],
		['#1a1212', '#4a2a22', '#ff5a1f'],
		['#1c1a10', '#3d3a22', '#ffd04a'],
		['#202024', '#4a4a50', '#ff7a3a'],
		['#0f1220', '#2a3048', '#7ad0ff'],
		['#140a0f', '#3d1f2d', '#ff4a7a'],
		['#0e1511', '#243a2a', '#9aff5a'],
		['#1a0f08', '#4a2f1a', '#ffb02a'],
	],
	ocean: [
		['#17427f', '#4d9a45', '#c9a86a'],
		['#0f4a5c', '#5c8f4a', '#a89870'],
		['#1d2f6b', '#6a4f8f', '#b9a6c9'],
		['#1b3f73', '#9a7a3e', '#d8c49a'],
		['#123a66', '#8a3f36', '#c79a74'],
		['#0c5a63', '#7a9a4a', '#e0d29a'],
		['#2b2f7a', '#3f8f6a', '#cfc7a0'],
		['#0f3b57', '#b0643a', '#e2c9a0'],
	],
	rocky: [
		['#a39a90', '#7b736b', '#c2b8a8'],
		['#b07a5a', '#7d4f38', '#d1a27c'],
		['#b59a76', '#8a7458', '#cbb48c'],
		['#8e949c', '#5f646b', '#b4b9bf'],
		['#6f675e', '#4a443e', '#9a8f80'],
		['#9c8cae', '#6d5f80', '#c8bddb'],
		['#8aa08a', '#5c6f5c', '#b9ccb7'],
		['#7e5d54', '#4f3a35', '#b8958a'],
	],
};

/**
 * Range of knob A then knob B per archetype: craters and highlands, bands and turbulence, sea level and clouds, cracks and their strength,
 * dunes and bleached poles, lava cracks and lakes. The two optional features (impact basins and ravines on a desert, a crater and rifts on
 * a rocky world, a crater and chaos terrain on ice, plains and calderas on lava, archipelagos and a cyclone on an ocean, storms and jets on
 * a giant) are drawn after these, so the offset and the first two knobs keep their place in the random stream. Their values still follow
 * these ranges, and the palette follows the palette count (`seed % palettes.length`).
 */
const KNOBS: Record<WorldArchetype, readonly [readonly [number, number], readonly [number, number]]> = {
	desert: [
		[14, 46],
		[0, 0.6],
	],
	gas: [
		[5, 16],
		[0.1, 0.35],
	],
	ice: [
		[2.5, 8],
		[0.35, 0.8],
	],
	lava: [
		[0.03, 0.12],
		[0, 1],
	],
	ocean: [
		[-0.12, 0.25],
		[0.02, 0.38],
	],
	rocky: [
		[3, 11],
		[0.15, 0.5],
	],
};

/** Share of worlds that have each optional feature, and the weakest strength one has. */
const FEATURE_CHANCE = 0.65;
const FEATURE_MIN = 0.4;
/** Most a palette turns in hue (a share of a turn) and in lightness (a ratio) from the picked one, both ways. */
const HUE_TURN = 0.04;
const LIGHT_SCALE = 0.15;

/** `hex` with its hue turned by `hue` (a share of a turn) and its lightness scaled by `light`. */
function retint(hex: string, hue: number, light: number) {
	const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
	const high = Math.max(r, g, b);
	const low = Math.min(r, g, b);
	const spread = high - low;
	const lightness = (high + low) / 2;
	const saturation = spread === 0 ? 0 : spread / (1 - Math.abs(2 * lightness - 1));
	const sector = spread === 0 ? 0 : high === r ? ((g - b) / spread + 6) % 6 : high === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
	const turned = (sector / 6 + hue + 1) % 1;
	const scaled = Math.min(0.97, lightness * light);
	const chroma = saturation * Math.min(scaled, 1 - scaled);
	const channel = (offset: number) => {
		const k = (offset + turned * 12) % 12;
		return scaled - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1));
	};
	return `#${[0, 8, 4].map(offset => Math.round(channel(offset) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** Palette `seed % palettes.length`, then the offset, the knobs, the features and the turn of the colors from the seed's own stream. */
export function worldParams(archetype: WorldArchetype, seed: number): WorldParams {
	const palettes = PALETTES[archetype];
	const random = createRandom(seed);
	const offset = [random() * 64, random() * 64, random() * 64] as const;
	const [[lowA, highA], [lowB, highB]] = KNOBS[archetype];
	const a = lowA + random() * (highA - lowA);
	const b = lowB + random() * (highB - lowB);
	/** Both numbers are drawn either way, so one feature switched off never moves the draws after it. */
	const feature = () => {
		const [roll, strength] = [random(), random()];
		return roll < FEATURE_CHANCE ? FEATURE_MIN + (1 - FEATURE_MIN) * strength : 0;
	};
	const c = feature();
	const d = feature();
	const hue = (random() * 2 - 1) * HUE_TURN;
	const light = 1 + (random() * 2 - 1) * LIGHT_SCALE;
	const [first, second, third] = palettes[seed % palettes.length];
	return { colors: [retint(first, hue, light), retint(second, hue, light), retint(third, hue, light)], knobs: [a, b, c, d], offset };
}

/** The body's own palette color for its orbit line, its dot and its name, the lava palettes start on black crust so theirs is the glow. */
export const tintOf = ({ archetype, seed }: GeneratedBody) => {
	const [first, , third] = worldParams(archetype, seed).colors;
	return archetype === 'lava' ? third : first;
};
