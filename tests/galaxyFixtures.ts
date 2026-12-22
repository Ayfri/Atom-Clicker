import { expect } from 'bun:test';
import { TOP_RODS } from '#data/rods.js';
import { PAID_PART_IDS, PAID_PARTS } from '#data/starship.js';
import { chromaticManager } from '#helpers/managers/ChromaticManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';

/** A flooded core on a fully upgraded reactor, which sits at its cap: 315,000 CPM with the last control rods, over the 300,000 CPM the shield test asks for. */
export function floodReactor(rods = TOP_RODS) {
	radiationManager.upgradeLevels = { coolant_pumps: 20, fusion_ignition: 10 };
	chromaticManager.upgradeLevels = { blue_coolant: 50 };
	radiationManager.rods = rods;
	radiationManager.setControlRodLevel(1);
	radiationManager.mass = 1e6;
	expect(radiationManager.currentCpm).toBe(radiationManager.maxCpm);
}

/** Grants the price of every paid part and pours it in full. */
export function payEveryPart() {
	for (const id of PAID_PART_IDS) {
		const { amount, currency } = PAID_PARTS[id].price;
		currenciesManager.add(currency, amount);
		galaxyManager.pourPart(id, 1);
	}
}
