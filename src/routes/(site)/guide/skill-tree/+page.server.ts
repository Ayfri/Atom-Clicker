import { GENERATORS, GENERATOR_TYPES } from '#data/generators.js';
import { GENERATOR_ICON_NAMES } from '#data/iconNames.js';
import { POWER_UP_DEFAULT_INTERVAL } from '#data/powerUp.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { UPGRADES } from '#data/upgrades.js';
import { OVERDRIVE_COST, OVERDRIVE_PERIOD_MS } from '#lib/constants.js';
import { compact, priceCell, priceText, purchaseRow, skillPrice, skillRows } from '#lib/server/guide.server.js';
import type { GuideCell } from '#lib/types/guide.js';

const offlineCaps = Object.values(UPGRADES)
	.filter(({ family }) => family === 'offline_cap')
	.map(purchaseRow);

/** Leveled families in one row, with the price of the first level. */
const familyRow = (family: string): GuideCell[] => {
	const levels = Object.values(UPGRADES).filter(upgrade => upgrade.family === family);
	const [{ cost, description, familyName, icon }] = levels;
	return [{ icon, text: familyName ?? family }, priceCell(cost), levels.length, description];
};

/** Capacity added by the first Temporal Expansion, on a base of 1. */
const expansion = Number(UPGRADES.stability_expansion_1.effects[0].amount);

export const load = () => ({
	autoBuyers: GENERATOR_TYPES.map((type): GuideCell[] => [
		{ icon: GENERATOR_ICON_NAMES[type], text: `Auto ${GENERATORS[type].name}` },
		priceCell(SKILL_UPGRADES[`${type}AutoBuy`].cost),
		priceCell(UPGRADES[`electron_auto_buy_speed_${type}`].cost),
	]),
	autoBuyersTotal: GENERATOR_TYPES.reduce((sum, type) => sum + SKILL_UPGRADES[`${type}AutoBuy`].cost.amount, 0),
	automation: skillRows(['autoClicker', 'autoUpgrade']),
	boosts: skillRows(['boostAssignAll', 'boostEvenSplit', 'higgsOverdrive', 'collider']),
	/** The late skills wait for star systems, they stay out of the count and of the page. */
	count: Object.values(SKILL_UPGRADES).filter(({ systems }) => !systems).length,
	/** The field alone gives x2 after 10 minutes, its capacity scales both the bonus and the time. */
	expansion: { max: compact(2 + expansion), minutes: Math.round(10 * (1 + expansion)) },
	fieldUpgrades: ['stability_boost', 'stability_speed', 'stability_expansion'].map(familyRow),
	higgsPerHour: Math.round(3_600_000 / ((POWER_UP_DEFAULT_INTERVAL[0] + POWER_UP_DEFAULT_INTERVAL[1]) / 2)),
	offline: [...skillRows(['offlineProgress', 'offlineAutoUpgrades', 'offlineAutoClick']), ...offlineCaps],
	overdrivePerHour: OVERDRIVE_COST * (3_600_000 / OVERDRIVE_PERIOD_MS),
	prices: {
		autoClicker: skillPrice('autoClicker'),
		autoMolecule: skillPrice('moleculeAutoBuy'),
		autoUpgrade: skillPrice('autoUpgrade'),
		boostDump: skillPrice('boostAssignAll'),
		magnetism: skillPrice('hoverCollection'),
		offline: skillPrice('offlineProgress'),
		photonRealm: skillPrice('purpleRealm'),
		radiationRealm: skillPrice('radiationRealm'),
		stabilityField: skillPrice('stabilityField'),
		steadyAutoClicker: skillPrice('stableAutomation'),
		steadyPhotons: priceText({
			...SKILL_UPGRADES.stableQuantumFlux.cost,
			amount: SKILL_UPGRADES.stableQuantumFlux.cost.amount + SKILL_UPGRADES.stableInteraction.cost.amount,
		}),
		unlockLevels: skillPrice('unlockLevels'),
	},
	realms: skillRows(['purpleRealm', 'hoverCollection', 'radiationRealm']),
	stability: skillRows(['stabilityField', 'stableAutomation', 'stableManipulation', 'stableQuantumFlux', 'stableInteraction', 'stableAnomalies']),
	unlockAmount: compact(SKILL_UPGRADES.unlockLevels.cost.amount),
});
