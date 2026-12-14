import { SHIELDS } from '#data/starship.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import type { GameManager } from '#helpers/managers/GameManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';

/** Share of its fuel a core at full rods burns per tick. */
const FULL_BURN = 0.02;

/** The output is held this far over the line, so one tick of full burn leaves it on the line. */
const HOLD_MARGIN = 1.03;

/** Fuel is added up to this far over the line, so inserts (and the intake burst they replay) come every ~10 s, not every second. */
const REFUEL_MARGIN = 1.2;

/** The ionization line, or the CPM of the shield under test once the fuel in the core reaches it. */
export function reactorTarget(): number {
	const line = radiationManager.ionizeCpm;
	const id = galaxyManager.testing;
	if (id === undefined) return line;
	const { cpm } = SHIELDS[id];
	return radiationManager.cpmFor(radiationManager.mass, 1) >= cpm ? Math.max(line, cpm) : line;
}

/**
 * Keeps the core on `reactorTarget()`: refuels only once the next tick would drop it under the line, with the whole Electron count that fuel needs
 * (the smaller one when the player holds less), then sets the rods. It never Ionizes and never keeps Electrons past an Ionize, so the refuel
 * rule of `GameManager.ionize` holds.
 */
export function steerReactor(manager: GameManager) {
	const target = reactorTarget();
	if (!radiationManager.unlocked || radiationManager.maxCpm < target || (radiationManager.ionizeReady && target === radiationManager.ionizeCpm)) return;

	const output = 10 * radiationManager.enrichmentBonus;
	const { mass, massPerElectron } = radiationManager;
	const electronsFor = (margin: number) => Math.ceil((target * margin / output - mass) / massPerElectron);
	const failing = mass * output * (1 - FULL_BURN) < target;
	if (failing && !manager.injectFuel(electronsFor(REFUEL_MARGIN)) && !manager.injectFuel(electronsFor(HOLD_MARGIN))) return;
	radiationManager.setControlRodLevel(target * HOLD_MARGIN / (radiationManager.mass * output));
}
