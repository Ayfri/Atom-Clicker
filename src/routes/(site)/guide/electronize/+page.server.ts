import { CurrenciesTypes } from '#data/currencies.js';
import { GENERATOR_TYPES } from '#data/generators.js';
import { PHOTON_UPGRADES } from '#data/photonUpgrades.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { KEEP_GENERATOR_UPGRADES, UPGRADES } from '#data/upgrades.js';
import { ELECTRONS_PROTONS_REQUIRED, MAX_BOOST_POINTS } from '#lib/constants.js';
import { compact, priceCell, priceText, purchaseRow, skillPrice, upgradeRows } from '#lib/server/guide.server.js';
import type { GuideCell } from '#lib/types/guide.js';

const { electron_boost: amplifier, electron_super_boost: overdrive } = PHOTON_UPGRADES;
const { proton_electron_boost_1: double, proton_electron_harvester: harvester } = UPGRADES;
const retention = UPGRADES[KEEP_GENERATOR_UPGRADES[0]];

const boostMultiplier = 1 + MAX_BOOST_POINTS * 0.1;
const autoBuyerPrices = GENERATOR_TYPES.map(type => SKILL_UPGRADES[`${type}AutoBuy`].cost.amount);
const firstGain = Number(harvester.effects[0].amount) * boostMultiplier;

const SHOPPING = [
	...['moleculeAutoBuy', 'autoUpgrade', 'stableAutomation', 'radiationRealm'].map(id => SKILL_UPGRADES[id]),
	...['electron_power_up_interval_1', 'electron_cosmic_synergy', 'electron_auto_upgrade_2', KEEP_GENERATOR_UPGRADES[0]].map(id => UPGRADES[id]),
];

export const load = () => ({
	autoBuyers: autoBuyerPrices.reduce((sum, price) => sum + price, 0),
	autoMolecule: skillPrice('moleculeAutoBuy'),
	autoUpgrade: skillPrice('autoUpgrade'),
	/** Before any bonus: one Electron at the threshold, one more for each ten times. */
	gains: [1, 2, 3, 4, 5, 6].map((electrons): GuideCell[] => [
		priceCell({ amount: electrons, currency: CurrenciesTypes.ELECTRONS }),
		priceCell({ amount: ELECTRONS_PROTONS_REQUIRED * 10 ** (electrons - 1), currency: CurrenciesTypes.PROTONS }),
	]),
	first: { boost: boostMultiplier, buyers: autoBuyerPrices.filter((_, i) => autoBuyerPrices.slice(0, i + 1).reduce((sum, price) => sum + price, 0) <= firstGain).length, gain: firstGain },
	maxBoostPoints: MAX_BOOST_POINTS,
	nextStep: compact(ELECTRONS_PROTONS_REQUIRED * 10),
	radiationRealm: skillPrice('radiationRealm'),
	raising: [
		purchaseRow(harvester),
		...[amplifier, overdrive].map(({ baseCost, description, maxLevel, name }): GuideCell[] => [
			{ icon: 'photon', text: name },
			priceCell({ amount: baseCost, currency: CurrenciesTypes.PHOTONS }),
			`${description(1)}, up to ${description(maxLevel).split(' ')[0]} at level ${maxLevel}`,
		]),
		...upgradeRows(['proton_electron_boost_1', 'proton_electron_boost_2', 'proton_electron_boost_3', 'proton_electron_boost_total_protonises']),
	],
	retention: { name: retention.name, price: priceText(retention.cost) },
	shopping: SHOPPING.toSorted((a, b) => a.cost.amount - b.cost.amount).map(purchaseRow),
	/** Holding the threshold plus the price of an upgrade gives the same Electrons before and after buying it. */
	spare: { held: compact(ELECTRONS_PROTONS_REQUIRED + double.cost.amount), name: double.name, price: compact(double.cost.amount) },
	threshold: compact(ELECTRONS_PROTONS_REQUIRED),
});
