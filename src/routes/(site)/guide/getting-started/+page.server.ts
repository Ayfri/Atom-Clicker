import { GENERATORS, GENERATOR_LEVEL_MULTIPLIER, GENERATOR_LEVEL_UP_COST, GENERATOR_TYPES, getGeneratorLevelMultiplier } from '#data/generators.js';
import { GENERATOR_ICON_NAMES } from '#data/iconNames.js';
import { POWER_UP_DEFAULT_INTERVAL, POWER_UPS } from '#data/powerUp.js';
import { UPGRADES } from '#data/upgrades.js';
import { APP_PRODUCTION_PERCENT, GENERATOR_COST_MULTIPLIER, PROTONS_ATOMS_REQUIRED } from '#lib/constants.js';
import { compact, priceCell, skillPrice, upgradeRows } from '#lib/server/guide.server.js';
import type { GuideCell } from '#lib/types/guide.js';

const { crystal, molecule } = GENERATORS;

const FIRST_UPGRADES = [
	'global_multiplier',
	'atomic_stability',
	'global_achievements_mul_1',
	'level_boost_1',
	'click_mastery',
	'level_mastery',
	'molecular_boost',
	'power_up_mastery',
];

/** Molecules owned when the next one costs about as much as the first Crystal. */
const moleculesBeforeCrystal = Math.floor(Math.log(crystal.cost.amount / molecule.cost.amount) / Math.log(GENERATOR_COST_MULTIPLIER));

/** Price of the first `count` copies together. */
const priceOfFirst = (count: number, base: number) => (base * (GENERATOR_COST_MULTIPLIER ** count - 1)) / (GENERATOR_COST_MULTIPLIER - 1);

export const load = () => ({
	appBonus: APP_PRODUCTION_PERCENT,
	clickShare: Math.round(
		Object.values(UPGRADES)
			.filter(({ family }) => family === 'click_power_aps')
			.reduce((sum, { effects }) => sum + Number(effects[0].amount) * 100, 0),
	),
	costGrowth: Math.round((GENERATOR_COST_MULTIPLIER - 1) * 100),
	crystal: { price: crystal.cost.amount, times: Math.round(crystal.rate / molecule.rate) },
	firstUpgrades: upgradeRows(FIRST_UPGRADES),
	generators: GENERATOR_TYPES.map((type): GuideCell[] => {
		const { cost, name, rate } = GENERATORS[type];
		return [
			{ icon: GENERATOR_ICON_NAMES[type], text: name },
			priceCell(cost),
			compact(rate),
			priceCell({ ...cost, amount: priceOfFirst(GENERATOR_LEVEL_UP_COST, cost.amount) }),
		];
	}),
	higgsMinutes: POWER_UP_DEFAULT_INTERVAL.map(ms => ms / 60_000),
	level: { every: GENERATOR_LEVEL_UP_COST, multiplier: GENERATOR_LEVEL_MULTIPLIER, total: getGeneratorLevelMultiplier(GENERATOR_LEVEL_UP_COST, 1) },
	molecule: {
		count: moleculesBeforeCrystal,
		next: compact(Math.round(molecule.cost.amount * GENERATOR_COST_MULTIPLIER ** moleculesBeforeCrystal)),
		price: molecule.cost.amount,
	},
	powerUps: POWER_UPS.map(({ duration, multiplier, name }): GuideCell[] => [
		name,
		`x${multiplier}`,
		`${duration / 1000} s`,
		`${Math.round(((multiplier - 1) * duration) / 1000)} s`,
	]),
	protonize: compact(PROTONS_ATOMS_REQUIRED),
	unlockLevels: skillPrice('unlockLevels'),
});
