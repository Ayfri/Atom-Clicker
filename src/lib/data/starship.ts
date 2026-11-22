import { CurrenciesTypes } from '#data/currencies.js';
import { zs } from '#data/elements.js';
import type { StarKind } from '#data/stars.js';
import type { Price } from '#lib/types/game.js';

/** In build order: the shipyard lists the parts and the 3D ship grows in this order, which follows the order their elements get identified. */
export const PART_IDS = [
	'truss',
	'life',
	'computer',
	'battery',
	'cabin',
	'telescope',
	'charts',
	'shield',
	'radiators',
	'thrusters',
	'clock',
	'rods',
	'plate',
	'shadow',
	'antenna',
	'pulse',
	'rtg',
] as const;
export type PartId = (typeof PART_IDS)[number];

/** The star charts are measured stars, not a payment. */
export type PaidPartId = Exclude<PartId, 'charts'>;

export interface PaidPart {
	/** Atomic numbers that must be identified in the Periodic Table before the part takes any payment. */
	elements: readonly number[];
	name: string;
	price: Price;
}

export const CHARTS_NAME = 'Star charts';
/** Ids from `stars.ts`, nearest first: the nearest stars all turn out too harsh, which is why the first flight goes 12 light-years out. */
export const STAR_CHART_TARGETS: readonly string[] = ['alpha_centauri', 'barnards_star', 'sirius', 'epsilon_eridani', 'epsilon_indi', 'tau_ceti'];
export const CHARTS_NEEDED = STAR_CHART_TARGETS.length;
/** Kinds of star the Orion hull survives without a shield. */
export const SUPPORTED_BY_HULL: readonly StarKind[] = ['sunlike'];
/** The stars are measured through it, so the charts wait for this part. */
export const CHARTS_PART = 'telescope' satisfies PaidPartId;

/**
 * Each price is about a day of its currency's income at the hour a balanced run identifies the part's elements, so the elements pace the
 * ship and a price only delays a part for a player who spends everything elsewhere. Starlight parts stay under half a day each on average
 * because Starlight also pays the studies. Decay Events only flow once Uranium is identified, so they only pay the last part.
 */
export const PAID_PARTS: Record<PaidPartId, PaidPart> = {
	antenna: { elements: zs('Au'), name: 'High-gain antenna', price: { amount: 40e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	battery: { elements: zs('Li'), name: 'Battery bank', price: { amount: 5e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	cabin: { elements: zs('Fe Ni'), name: 'Crew module', price: { amount: 3e15, currency: CurrenciesTypes.STARLIGHT } },
	clock: { elements: zs('Cs'), name: 'Atomic clock', price: { amount: 50e9, currency: CurrenciesTypes.RED_LIGHT } },
	computer: { elements: zs('Si'), name: 'Flight computer', price: { amount: 6e9, currency: CurrenciesTypes.RED_LIGHT } },
	life: { elements: zs('C N O'), name: 'Life support', price: { amount: 1.5e9, currency: CurrenciesTypes.GREEN_LIGHT } },
	plate: { elements: zs('W'), name: 'Pusher plate', price: { amount: 6e15, currency: CurrenciesTypes.STARLIGHT } },
	pulse: { elements: zs('U'), name: 'Pulse units', price: { amount: 1e6, currency: CurrenciesTypes.DECAY_EVENTS } },
	radiators: { elements: zs('Cu Ag'), name: 'Radiators', price: { amount: 4e15, currency: CurrenciesTypes.STARLIGHT } },
	rods: { elements: zs('Gd Hf'), name: 'Control rods', price: { amount: 30e9, currency: CurrenciesTypes.GREEN_LIGHT } },
	rtg: { elements: zs('Po'), name: 'RTG power', price: { amount: 25e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	shadow: { elements: zs('Pb'), name: 'Shadow shield', price: { amount: 120e9, currency: CurrenciesTypes.RED_LIGHT } },
	shield: { elements: zs('B'), name: 'Neutron shield', price: { amount: 8e9, currency: CurrenciesTypes.GREEN_LIGHT } },
	telescope: { elements: zs('Be'), name: 'Telescope', price: { amount: 20e9, currency: CurrenciesTypes.RED_LIGHT } },
	thrusters: { elements: zs('Xe'), name: 'Ion thrusters', price: { amount: 15e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	truss: { elements: zs('Al Ti'), name: 'Truss', price: { amount: 1.5e15, currency: CurrenciesTypes.STARLIGHT } },
};

export const PAID_PART_IDS = PART_IDS.filter((id): id is PaidPartId => id !== 'charts');

/** The shipyard opens with the elements of the truss, the part every other one hangs on. */
export const SHIPYARD_ELEMENTS = PAID_PARTS.truss.elements;
