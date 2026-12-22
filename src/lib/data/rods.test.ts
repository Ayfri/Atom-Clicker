import { beforeEach, describe, expect, test } from 'bun:test';
import { CHROMATIC_UPGRADES } from '#data/chromatic.js';
import { RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import { reactorCeiling, ROD_MATERIALS, TOP_RODS } from '#data/rods.js';
import { SHIELDS } from '#data/starship.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';

beforeEach(() => gameManager.resetAll());

const atMaxLevel = (registry: Record<string, { maxLevel: number }>) => Object.fromEntries(Object.entries(registry).map(([id, { maxLevel }]) => [id, maxLevel]));

describe('reactorCeiling', () => {
	test('equals the live cap with every Radiation and Prism level maxed, at each tier', () => {
		gameManager.radiationUpgrades = atMaxLevel(RADIATION_UPGRADES);
		gameManager.chromaticUpgrades = atMaxLevel(CHROMATIC_UPGRADES);
		for (let rods = 0; rods <= TOP_RODS; rods++) {
			radiationManager.rods = rods;
			expect(radiationManager.maxCpm, ROD_MATERIALS[rods].id).toBeCloseTo(reactorCeiling(rods));
		}
	});

	test('only the last tier reaches the Flare shield test', () => {
		expect(reactorCeiling(TOP_RODS - 1)).toBeLessThan(SHIELDS.flare_1.cpm);
		expect(reactorCeiling(TOP_RODS)).toBeGreaterThanOrEqual(SHIELDS.flare_1.cpm);
	});
});
