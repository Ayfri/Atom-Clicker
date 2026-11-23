import { CHROMATIC_COLORS, CHROMATIC_UPGRADES, getChromaticUpgradeCost, WHITE_RECIPE } from '#data/chromatic.js';
import { studyCost } from '#data/cosmos.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { decayCost, ELEMENTS } from '#data/elements.js';
import { DECAY_EVENTS_PER_SECOND, DECAY_SITES, MAX_UNREAD, siteStudyCost, type SiteId } from '#data/sites.js';
import { chromaticManager } from '#helpers/managers/ChromaticManager.svelte.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';

/**
 * Cheapest Prism upgrade the bot can buy, priced in colored Light so a White cost counts the WHITE_RECIPE of each color it eats.
 * Recombines just enough White Light first when a White upgrade is the one within reach, so the colors are not drained for nothing.
 */
export function cheapestChromaticUpgrade(): string | null {
	let best: { id: string; missingWhite: number; price: number } | null = null;
	for (const upgrade of Object.values(CHROMATIC_UPGRADES)) {
		const level = chromaticManager.level(upgrade.id);
		if (level >= upgrade.maxLevel || !chromaticManager.isUnlocked(upgrade) || (upgrade.table && !periodicManager.unlocked)) continue;
		const cost = getChromaticUpgradeCost(upgrade, level);
		const white = upgrade.currencies.includes(CurrenciesTypes.WHITE_LIGHT);
		const missingWhite = white ? Math.max(0, cost - currenciesManager.getAmount(CurrenciesTypes.WHITE_LIGHT)) : 0;
		const reachable = white ? chromaticManager.recombinable >= missingWhite : chromaticManager.canAfford(upgrade);
		const price = white ? cost * WHITE_RECIPE * CHROMATIC_COLORS.length : cost * upgrade.currencies.length;
		if (reachable && (!best || price < best.price)) best = { id: upgrade.id, missingWhite, price };
	}
	if (best?.missingWhite) chromaticManager.recombine(Math.ceil(best.missingWhite));
	return best?.id ?? null;
}

/** Starlight kept for the Aperture level or the instrument the Cosmos waits on, the next instrument needs the Aperture maxed first. */
export function cosmosReserve(): number {
	if (cosmosManager.nextDiscovery) return cosmosManager.canObserve ? 0 : cosmosManager.nextApertureCost;
	const instrument = cosmosManager.research ? null : cosmosManager.nextInstrument;
	if (!instrument) return 0;
	return cosmosManager.apertureMaxed ? instrument.cost : cosmosManager.nextApertureCost;
}

/**
 * A study pays back in a time set by its level alone, so the lowest level goes first. While saving for the Aperture level or the
 * instrument that unlocks the next discovery, a study is only bought when it pays itself back before that purchase was affordable.
 */
export function bestStudy(starlightNeeded: number): { cost: number; id: string } | null {
	const reserve = cosmosReserve() + starlightNeeded;
	const starlight = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
	let best: { cost: number; id: string; level: number } | null = null;
	for (const object of cosmosManager.objects) {
		const level = cosmosManager.level(object.id);
		const cost = studyCost(object, level);
		const left = starlight - cost;
		if (left < 0) continue;
		const payback = (cost * (1 + level)) / cosmosManager.starlightOf(object.id);
		if (left < reserve && payback > (reserve - left) / cosmosManager.starlightPerSecond) continue;
		if (!best || level < best.level || (level === best.level && cost < best.cost)) best = { cost, id: object.id, level };
	}
	return best ? { cost: best.cost, id: best.id } : null;
}

/** The idle source whose next element finishes soonest, leaving out the ones that still wait on an element or a discovery, or hold too many unread elements. */
export function bestForgeSite(): SiteId | null {
	let best: { eta: number; id: SiteId } | null = null;
	for (const id of periodicManager.open) {
		const status = periodicManager.statuses[id];
		const rate = periodicManager.rateOf(id);
		if (status.kind !== 'idle' || status.missing.length || status.object || rate <= 0 || periodicManager.unreadOf(id).length >= MAX_UNREAD) continue;
		const eta = (ELEMENTS[status.z - 1].need - status.progress) / rate;
		if (!best || eta < best.eta) best = { eta, id };
	}
	return best?.id ?? null;
}

/**
 * The site holding a forge with the longest wait left, when studying it saves more than an hour and leaves the Starlight saved for the next
 * discovery. A study level divides the wait by `(level + 2) / (level + 1)`. A decay site also counts while an element waits for Decay
 * events, ranked by the hours its study saves on that wait, scaled by `level + 2` to stand on the same scale as a forge `eta`.
 */
export function bestSiteStudy(starlightNeeded: number): SiteId | null {
	const reserve = cosmosReserve() + starlightNeeded;
	const starlight = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
	const held = currenciesManager.getAmount(CurrenciesTypes.DECAY_EVENTS);
	const unaffordable = periodicManager.ready.map(z => decayCost(ELEMENTS[z - 1])).filter(cost => cost > held);
	const deficit = unaffordable.length ? Math.min(...unaffordable) - held : 0;
	const rate = periodicManager.decayEventsPerSecond;
	let best: { eta: number; id: SiteId } | null = null;
	for (const id of periodicManager.open) {
		const level = periodicManager.forge(id).level;
		if (starlight - siteStudyCost(level) < reserve) continue;
		let eta = periodicManager.etaOf(id);
		if (!Number.isFinite(eta) || eta / (level + 2) < 3600) eta = 0;
		if (DECAY_SITES.includes(id) && deficit > 0) {
			const saving = rate > 0 ? deficit / rate - deficit / (rate + DECAY_EVENTS_PER_SECOND) : Infinity;
			if (saving >= 3600) eta = Math.max(eta, saving * (level + 2));
		}
		if (eta > 0 && (!best || eta > best.eta)) best = { eta, id };
	}
	return best?.id ?? null;
}
