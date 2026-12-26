import { CurrenciesTypes } from '#data/currencies.js';
import { ALL_PHOTON_UPGRADES, EXCITED_PHOTON_UPGRADES, getPhotonUpgradeCost, PHOTON_UPGRADES } from '#data/photonUpgrades.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { compact, priceCell, skillPrice } from '#lib/server/guide.server.js';
import type { PhotonUpgrade } from '#lib/types/game.js';
import type { GuideCell } from '#lib/types/guide.js';

/** Share of circles that are golden before any upgrade. */
const BASE_EXCITED_CHANCE = 0.002;
/** Seconds between two circles before any upgrade. */
const BASE_SPAWN_SECONDS = 2;

/** From the cheapest first level to the dearest. */
const rows = (upgrades: Record<string, PhotonUpgrade>): GuideCell[][] =>
	Object.values(upgrades)
		.toSorted((a, b) => a.baseCost - b.baseCost)
		.map(({ baseCost, currency = CurrenciesTypes.PHOTONS, description, maxLevel, name }) => [
			name,
			priceCell({ amount: baseCost, currency }),
			maxLevel,
			description(1),
		]);

const maxedAmount = (id: string) => Number(ALL_PHOTON_UPGRADES[id].effects(ALL_PHOTON_UPGRADES[id].maxLevel)[0].amount);

const totalPrice = (id: string) => {
	const upgrade = ALL_PHOTON_UPGRADES[id];
	return Array.from({ length: upgrade.maxLevel }, (_, level) => getPhotonUpgradeCost(upgrade, level)).reduce((sum, cost) => sum + cost, 0);
};

const fluxChance = BASE_EXCITED_CHANCE + maxedAmount('cheap_excited_spawn_boost');
const oneIn = (chance: number) => Math.round(1 / chance);

export const load = () => ({
	excited: rows(EXCITED_PHOTON_UPGRADES),
	excitedOdds: { base: oneIn(BASE_EXCITED_CHANCE), flux: oneIn(fluxChance), full: oneIn(fluxChance + maxedAmount('quantum_fluctuation')) },
	fasterCircles: {
		levels: PHOTON_UPGRADES.photon_spawn_rate.maxLevel,
		seconds: compact(BASE_SPAWN_SECONDS * maxedAmount('photon_spawn_rate')),
		times: Math.round(1 / maxedAmount('photon_spawn_rate')),
		total: compact(totalPrice('photon_spawn_rate')),
	},
	/** 30 circles a minute, worth 5.5 Photons on average. */
	firstMinute: Math.round((60 / BASE_SPAWN_SECONDS) * 5.5),
	magnetism: { minutes: Math.round(SKILL_UPGRADES.hoverCollection.cost.amount / ((60 / BASE_SPAWN_SECONDS) * 5.5)), price: skillPrice('hoverCollection') },
	realm: skillPrice('purpleRealm'),
	realmAtoms: compact(SKILL_UPGRADES.purpleRealm.cost.amount),
	targeting: EXCITED_PHOTON_UPGRADES.excited_auto_click.baseCost,
	upgrades: rows(PHOTON_UPGRADES),
});
