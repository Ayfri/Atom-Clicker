import { describe, expect, test } from 'bun:test';
import type { WorldArchetype } from '#data/systems.js';
import { PALETTES, worldParams } from './palettes.js';

const ARCHETYPES = Object.keys(PALETTES) as WorldArchetype[];
const SEEDS = Array.from({ length: 400 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0);

describe.each(ARCHETYPES)('%s', archetype => {
	const worlds = SEEDS.map(seed => worldParams(archetype, seed));

	test('a world is the same on every call', () => {
		for (const seed of SEEDS.slice(0, 20)) expect(worldParams(archetype, seed)).toEqual(worldParams(archetype, seed));
	});

	test('every color is a valid hex, however far the palette is turned', () => {
		for (const { colors } of worlds) for (const color of colors) expect(color).toMatch(/^#[0-9a-f]{6}$/);
	});

	test('each feature is absent on some worlds and strong on others, never faint', () => {
		for (const at of [2, 3] as const) {
			const strengths = worlds.map(({ knobs }) => knobs[at]);
			expect(strengths.some(strength => strength === 0)).toBe(true);
			expect(strengths.some(strength => strength > 0)).toBe(true);
			expect(Math.min(...strengths.filter(strength => strength > 0))).toBeGreaterThanOrEqual(0.4);
			expect(Math.max(...strengths)).toBeLessThanOrEqual(1);
		}
	});

	test('two worlds of one palette are turned apart', () => {
		const [first, second] = SEEDS.filter(seed => seed % PALETTES[archetype].length === 0);
		expect(worldParams(archetype, first).colors).not.toEqual(worldParams(archetype, second).colors);
	});
});
