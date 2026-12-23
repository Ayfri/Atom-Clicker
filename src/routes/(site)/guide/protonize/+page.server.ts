import { CurrenciesTypes } from '#data/currencies.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { UPGRADES } from '#data/upgrades.js';
import { ELECTRONS_PROTONS_REQUIRED, MAX_BOOST_POINTS, PROTONS_ATOMS_REQUIRED } from '#lib/constants.js';
import { compact, priceCell, priceText, skillPrice, upgradeRows } from '#lib/server/guide.server.js';
import type { GuideCell } from '#lib/types/guide.js';

/** Before any bonus the gain is the square root of the atoms held over the threshold. */
const atomsFor = (protons: number) => protons ** 2 * PROTONS_ATOMS_REQUIRED;
const protonsFor = (atoms: number) => Math.floor(Math.sqrt(atoms / PROTONS_ATOMS_REQUIRED));

const power = UPGRADES.proton_boost_1.cost.amount;
const autoClicker = SKILL_UPGRADES.autoClicker.cost.amount;
const photonRealm = SKILL_UPGRADES.purpleRealm.cost.amount;

const FIRST_UPGRADES = [
	'proton_boost_1',
	'protonise_start_1',
	'proton_boost_2',
	'protonise_boost_1',
	'proton_community_power',
	'proton_electron_harvester',
	'proton_collector',
	'proton_prestige_bonus',
	'proton_quantum_resonance',
];

export const load = () => ({
	autoClicker: skillPrice('autoClicker'),
	boostDump: skillPrice('boostAssignAll'),
	electronize: compact(ELECTRONS_PROTONS_REQUIRED),
	firstPowers: compact(atomsFor(power + UPGRADES.proton_boost_2.cost.amount)),
	gains: [1, 2, power, 10, autoClicker, 100, 1000].map((protons): GuideCell[] => [
		priceCell({ amount: protons, currency: CurrenciesTypes.PROTONS }),
		priceCell({ amount: atomsFor(protons), currency: CurrenciesTypes.ATOMS }),
	]),
	maxBoost: { multiplier: 1 + MAX_BOOST_POINTS * 0.1, points: MAX_BOOST_POINTS },
	/** Buying the Photon Realm just before the reset, when holding ten times its price. */
	photonRealm: {
		held: compact(photonRealm * 10),
		price: compact(photonRealm),
		with: protonsFor(photonRealm * 9),
		without: protonsFor(photonRealm * 10),
	},
	power: { atoms: compact(atomsFor(power)), price: priceText(UPGRADES.proton_boost_1.cost) },
	stabilityField: skillPrice('stabilityField'),
	threshold: compact(PROTONS_ATOMS_REQUIRED),
	upgrades: upgradeRows(FIRST_UPGRADES),
});
