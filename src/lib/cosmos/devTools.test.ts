import { beforeEach, expect, test } from 'bun:test';
import { STARS_BY_ID } from '#data/stars.js';
import { SHIELD_IDS } from '#data/starship.js';
import { generateSystem } from '#data/systems.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { ownShield, settleFrontier } from './devTools.svelte.js';

beforeEach(() => gameManager.resetAll());

/** The skip tools write state the game reads back, so a reload after them keeps every colony, survey and shield. */
test('settling the frontier with every shield survives a reload', () => {
	for (const id of SHIELD_IDS) ownShield(id);
	settleFrontier();
	const stars = galaxyManager.frontier.filter(id => id !== 'sol');
	expect(stars.length).toBeGreaterThan(2);
	expect(galaxyManager.systems).toBe(stars.length);
	for (const star of stars) expect(galaxyManager.surveyed[star]).toHaveLength(generateSystem(STARS_BY_ID[star]).bodies.length);
	expect(galaxyManager.sunFound).toHaveLength(stars.length);
	expect(galaxyManager.location).toBe('sol');

	const state = structuredClone(galaxyManager.getState());
	galaxyManager.loadState(state);
	expect(galaxyManager.getState()).toEqual(state);
	expect(galaxyManager.shields).toEqual([...SHIELD_IDS]);
});
