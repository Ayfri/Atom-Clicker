import { CurrenciesTypes } from '#data/currencies.js';
import { zs } from '#data/elements.js';
import type { Price } from '#lib/types/game.js';

export const PART_IDS = ['charts', 'hull', 'pulse', 'rtg'] as const;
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
export const CHARTS_NEEDED = 6;

/** Identified together, they open the shipyard. */
export const SHIPYARD_ELEMENTS = zs('U Po');

export const PAID_PARTS: Record<PaidPartId, PaidPart> = {
	hull: { elements: zs('Fe Ti'), name: 'Hull', price: { amount: 17e15, currency: CurrenciesTypes.STARLIGHT } },
	pulse: { elements: zs('U'), name: 'Pulse units', price: { amount: 1e6, currency: CurrenciesTypes.DECAY_EVENTS } },
	rtg: { elements: zs('Po'), name: 'RTG power', price: { amount: 25e9, currency: CurrenciesTypes.BLUE_LIGHT } },
};

export const PAID_PART_IDS = Object.keys(PAID_PARTS) as PaidPartId[];
