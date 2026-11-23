import { CHROMATIC_UPGRADES } from '#data/chromatic.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { zs } from '#data/elements.js';
import { RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import type { Price } from '#lib/types/game.js';

export interface RodMaterial {
	/** Multiplies the whole reactor cap, Coolant Pumps, Fusion Ignition and Blue Coolant included. */
	cap: number;
	colors: {
		/** Gradient of the rod sprite across its width: dark side, sheen, mid, far edge. */
		stops: [string, string, string, string];
		/** The glowing tip is drawn in the reactor's accent color for the first material only. */
		tip: string | null;
	};
	/** Atomic numbers that must be identified before the material is fitted. */
	elements: readonly number[];
	id: string;
	name: string;
}

/** A material fitted over the starting one, paid in Light, which survives every prestige. */
export interface RodTier extends RodMaterial {
	price: Price;
}

/**
 * Lead opens the rod ladder, and each tier then waits for its own absorbers: Europium comes much later (about 377 h in a balanced run) and
 * sits in another chain of `sites.ts`. The cap must not rise before the shadow shield is in reach.
 */
export const RODS_ELEMENT = zs('Pb')[0];

/** The starting material, fitted from the beginning and free. */
const STEEL: RodMaterial = {
	cap: 1,
	colors: { stops: ['#1b2126', '#59636b', '#3a4249', '#14191d'], tip: null },
	elements: [],
	id: 'steel',
	name: 'Boron steel',
};

/**
 * The tiers over steel, in fitting order. The reactor holds its tier as a count, so the list never reorders and a tier is never inserted. The
 * leaderboard audit reads it: a tier price never goes up and a tier cap never goes down, or it refuses honest saves. The ceilings with every
 * upgrade maxed are 126,000 (steel), 157,500, 189,000, 252,000 and 315,000 CPM: Flare shield I tests at 300,000, which only the last tier reaches.
 * A higher cap also lets an Ionize flash peak higher: the flash grows with `(peak / line)^2`, up to x6.25 with europium oxide, and the radiation
 * multiplier on atoms goes up to x2.5. `maxStarlightEarned` bounds both through the save's own rods. A 30-day balanced simulation fits the
 * europium oxide rods at 435 h and passes the shield test at 447 h, makes 135 Ionizes by day 30 against 58 for the old cap and ends at 2.69T Starlight/s.
 * The ladder's prices spread over the three Lights so they don't all compete with the Shadow shield's Red Light at Lead.
 * Each tier costs several times the one before it, so the first fit comes at once and the last one is a goal of its own. The four prices
 * total 425 billion Light, 5.9 days of the Light a balanced run earns in the 24 hours before Lead (71.6 billion), which already holds
 * 256 billion in reserve when Lead is identified: the first two tiers are fitted that hour (334 h), hafnium at 398 h and europium oxide at
 * 435 h. The shield is still bought at 483 h, its Colonists are the later wait.
 */
export const ROD_TIERS: readonly RodTier[] = [
	{
		cap: 1.25,
		colors: { stops: ['#0e0f12', '#2a2c31', '#1c1d21', '#0a0a0c'], tip: '#9ca3af' },
		elements: zs('B'),
		id: 'boron_carbide',
		name: 'Boron carbide',
		price: { amount: 5e9, currency: CurrenciesTypes.GREEN_LIGHT },
	},
	{
		cap: 1.5,
		colors: { stops: ['#3b4048', '#d9dee5', '#8b929c', '#2a2e34'], tip: '#e5e7eb' },
		elements: zs('Ag In Cd'),
		id: 'silver_indium_cadmium',
		name: 'Silver-indium-cadmium',
		price: { amount: 30e9, currency: CurrenciesTypes.RED_LIGHT },
	},
	{
		cap: 2,
		colors: { stops: ['#1a2230', '#7d93b2', '#45566e', '#121821'], tip: '#93c5fd' },
		elements: zs('Hf'),
		id: 'hafnium',
		name: 'Hafnium',
		price: { amount: 90e9, currency: CurrenciesTypes.BLUE_LIGHT },
	},
	{
		cap: 2.5,
		colors: { stops: ['#2a2024', '#c9b8bd', '#8c7479', '#1d1517'], tip: '#f87171' },
		elements: zs('Eu'),
		id: 'europium_oxide',
		name: 'Europium oxide',
		price: { amount: 300e9, currency: CurrenciesTypes.RED_LIGHT },
	},
];

/** Indexed by the tier fitted: steel at 0, then `ROD_TIERS`. */
export const ROD_MATERIALS: readonly RodMaterial[] = [STEEL, ...ROD_TIERS];

export const TOP_RODS = ROD_TIERS.length;

export const isRodTier = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= TOP_RODS;

/**
 * The output cap with every Coolant Pumps, Fusion Ignition and Blue Coolant level bought, at `rods` tiers fitted. The formula is the one of
 * `RadiationManager.maxCpm`, a test keeps both equal.
 */
export function reactorCeiling(rods: number): number {
	const pumps = RADIATION_UPGRADES.coolant_pumps.maxLevel;
	const ignition = RADIATION_UPGRADES.fusion_ignition.maxLevel;
	const coolant = CHROMATIC_UPGRADES.blue_coolant.maxLevel;
	return (1000 * (1 + pumps * 0.5) + 1000 * ignition) * (1 + 0.1 * coolant) * ROD_MATERIALS[rods].cap;
}

/** What the tiers 1 to `rods` cost, in the currency of each price. A count past the ladder prices the whole of it. */
export function rodsSpending(rods: number): Partial<Record<CurrencyName, number>> {
	const spent: Partial<Record<CurrencyName, number>> = {};
	for (const { price } of ROD_TIERS.slice(0, rods)) spent[price.currency] = (spent[price.currency] ?? 0) + price.amount;
	return spent;
}
