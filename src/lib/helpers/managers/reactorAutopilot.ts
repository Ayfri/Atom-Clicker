import { SHIELDS } from '#data/starship.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import type { GameManager } from '#helpers/managers/GameManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';

/** A core at full rods burns 2% of its fuel per tick, so the output is held this far over the line to stay on it until the next tick. */
const HOLD_MARGIN = 1.03;

/** The ionization line, or the CPM of the shield under test once the fuel in the core reaches it. */
export function reactorTarget(): number {
	const line = radiationManager.ionizeCpm;
	const id = galaxyManager.testing;
	if (id === undefined) return line;
	const { cpm } = SHIELDS[id];
	return radiationManager.cpmFor(radiationManager.mass, 1) >= cpm ? Math.max(line, cpm) : line;
}

/**
 * Keeps the core on `reactorTarget()`: adds the whole Electron count that fuel needs, only when the player holds it, then sets the rods.
 * It never Ionizes and never keeps Electrons past an Ionize, so the refuel rule of `GameManager.ionize` holds.
 */
export function steerReactor(manager: GameManager) {
	const target = reactorTarget();
	if (!radiationManager.unlocked || radiationManager.maxCpm < target || (radiationManager.ionizeReady && target === radiationManager.ionizeCpm)) return;

	const goal = target * HOLD_MARGIN;
	const output = 10 * radiationManager.enrichmentBonus;
	const missing = goal / output - radiationManager.mass;
	if (missing > 0 && !manager.injectFuel(Math.ceil(missing / radiationManager.massPerElectron))) return;
	radiationManager.setControlRodLevel(goal / (radiationManager.mass * output));
}
