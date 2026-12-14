import { describe, expect, test } from 'bun:test';
import { GENERATOR_TYPES } from '#data/generators.js';
import { NEARBY_STARS } from '#data/stars.js';
import { generateSystem } from '#data/systems.js';
import { WORLD_GENERATORS, worldGenerator } from '#data/worldGenerators.js';

describe('world generators', () => {
	test('worlds only feed the six smallest tiers, and no tier is fed twice', () => {
		const tiers = Object.values(WORLD_GENERATORS).map(({ tier }) => tier);
		expect(tiers.toSorted()).toEqual(GENERATOR_TYPES.slice(0, 6).toSorted());
	});

	test('belts, asteroids and comets feed nothing, planets and moons always do', () => {
		for (const star of NEARBY_STARS) {
			for (const body of generateSystem(star).bodies) {
				expect(worldGenerator(body) !== undefined).toBe(body.kind === 'planet' || body.kind === 'moon');
			}
		}
	});
});
