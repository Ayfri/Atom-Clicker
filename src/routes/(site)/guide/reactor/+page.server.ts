import { CurrenciesTypes } from '#data/currencies.js';
import { getRadiationUpgradeCost, RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import { IONIZE_CPM, IONIZE_CPM_STEP, IONIZE_HOLD_SECONDS, MASS_PER_ELECTRON, radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { compact, priceCell, skillPrice } from '#lib/server/guide.server.js';
import type { GuideCell } from '#lib/types/guide.js';

/** Reads the real reactor with some upgrades and a power set, then puts it back: its formulas live in the manager only. */
function reactorWith<T>(upgradeLevels: Record<string, number>, power: number, read: () => T): T {
	const before = { power: radiationManager.controlRodLevel, upgradeLevels: radiationManager.upgradeLevels };
	radiationManager.controlRodLevel = power;
	radiationManager.upgradeLevels = upgradeLevels;
	try {
		return read();
	} finally {
		radiationManager.controlRodLevel = before.power;
		radiationManager.upgradeLevels = before.upgradeLevels;
	}
}

const { breeder_reactor, coolant_pumps, graphite_moderators, isotopic_enrichment } = RADIATION_UPGRADES;

/** Electrons for every level up to `levels`. */
const totalPrice = (upgrade: (typeof RADIATION_UPGRADES)[string], levels: number) =>
	Array.from({ length: levels }, (_, level) => getRadiationUpgradeCost(upgrade, level)).reduce((sum, cost) => sum + cost, 0);

const capWith = (pumps: number) => reactorWith({ coolant_pumps: pumps }, 1, () => radiationManager.maxCpm);
const pumps = Array.from({ length: coolant_pumps.maxLevel + 1 }, (_, level) => level).find(level => capWith(level) >= IONIZE_CPM)!;
const moderators = graphite_moderators.maxLevel;

/** Electrons to inject so the core is still on the ionization line at the end of the hold, at full power. */
const fuelWith = (enrichment: number) =>
	reactorWith({ graphite_moderators: moderators, isotopic_enrichment: enrichment }, 1, () => {
		const endMass = IONIZE_CPM / radiationManager.cpmFor(1, 1);
		return endMass / (1 - radiationManager.decayRatePercent) ** IONIZE_HOLD_SECONDS / MASS_PER_ELECTRON;
	});

/** The enrichment level where one more costs as much as the fuel it saves. */
const enrichment = Array.from({ length: isotopic_enrichment.maxLevel + 1 }, (_, level) => level).reduce((best, level) =>
	totalPrice(isotopic_enrichment, level) + fuelWith(level) < totalPrice(isotopic_enrichment, best) + fuelWith(best) ? level : best,
);

/** Rounded up to two digits: a player injects a share of the bank, never an exact amount. */
const roundUp = (value: number) => {
	const step = 10 ** (Math.floor(Math.log10(value)) - 1);
	return Math.ceil(value / step) * step;
};
const fuel = roundUp(fuelWith(enrichment));
const fuelMass = fuel * MASS_PER_ELECTRON;

/** Enough regeneration to fill the core in a few minutes with the lever off, for a tenth of the fuel's price. */
const BREEDER_LEVELS = 5;
const regen = reactorWith({ breeder_reactor: BREEDER_LEVELS }, 0, () => radiationManager.regenRate);

const planUpgrades = [
	{ levels: pumps, upgrade: coolant_pumps, why: 'Raises the cap to the line' },
	{ levels: enrichment, upgrade: isotopic_enrichment, why: 'Reaches the cap with less fuel' },
	{ levels: BREEDER_LEVELS, upgrade: breeder_reactor, why: 'Fills the core for free' },
	{ levels: moderators, upgrade: graphite_moderators, why: 'Makes the fuel last through the minute' },
];

const electrons = (amount: number) => priceCell({ amount, currency: CurrenciesTypes.ELECTRONS });

const EXAMPLE_MASS = 50;

export const load = () => ({
	bareCap: compact(capWith(0)),
	breeder: breeder_reactor.name,
	example: {
		electrons: compact(EXAMPLE_MASS / MASS_PER_ELECTRON),
		mass: EXAMPLE_MASS,
		rows: [0.25, 0.5, 1].map(power =>
			reactorWith({}, power, (): GuideCell[] => {
				const cpm = radiationManager.cpmFor(EXAMPLE_MASS, power);
				const burn = radiationManager.decayRatePercent;
				return [
					`${power * 100}%`,
					`${compact(cpm)} CPM`,
					`x${compact(radiationManager.multiplierFor(cpm))}`,
					compact(EXAMPLE_MASS * burn),
					`${Math.round(Math.LN2 / burn)} s`,
				];
			}),
		),
	},
	holdSeconds: IONIZE_HOLD_SECONDS,
	line: compact(IONIZE_CPM),
	lineMultiplier: `x${compact(reactorWith({}, 1, () => radiationManager.multiplierFor(IONIZE_CPM)))}`,
	plan: {
		breederLevels: BREEDER_LEVELS,
		fillMinutes: Math.ceil(fuelMass / regen / 60),
		fuel: compact(fuel),
		mass: compact(fuelMass),
		pumps,
		rows: planUpgrades.map(({ levels, upgrade, why }): GuideCell[] => [upgrade.name, levels, electrons(totalPrice(upgrade, levels)), why]),
		shortCap: compact(capWith(pumps - 1)),
		total: compact(roundUp(planUpgrades.reduce((sum, { levels, upgrade }) => sum + totalPrice(upgrade, levels), 0))),
	},
	pumpLevels: coolant_pumps.maxLevel,
	realm: skillPrice('radiationRealm'),
	step: compact(IONIZE_CPM_STEP),
	unitsPerElectron: MASS_PER_ELECTRON,
	upgrades: Object.values(RADIATION_UPGRADES)
		.filter(({ ionizes }) => !ionizes)
		.toSorted((a, b) => a.baseCost - b.baseCost)
		.map(({ baseCost, description, maxLevel, name }): GuideCell[] => [name, electrons(baseCost), description(1), maxLevel, description(maxLevel)]),
});
