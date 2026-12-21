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

/** Lead opens the rod ladder, each tier then waits for its own absorbers. The cap must not rise before the shadow shield is in reach. */
export const RODS_ELEMENT = zs('Pb')[0];

const STEEL: RodMaterial = {
	cap: 1,
	colors: { stops: ['#1b2126', '#59636b', '#3a4249', '#14191d'], tip: null },
	elements: [],
	id: 'steel',
	name: 'Boron steel',
};

/**
 * The tiers over steel in fitting order, saved as a count: never reorder or insert. The audit reads them: price never up, cap never down.
 * Maxed ceilings run 126,000 to 315,000 CPM, so Flare shield I (300,000) needs the last tier.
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
