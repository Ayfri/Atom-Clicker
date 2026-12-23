/**
 * What the guide pages read from the game at build time, so a rebalance never leaves a wrong number in them and they ship no game code.
 */
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { UPGRADES } from '#data/upgrades.js';
import type { Price, Upgrade } from '#lib/types/game.js';
import type { GuideCell, GuideRichCell } from '#lib/types/guide.js';
import { formatNumber } from '#lib/utils.js';

/** Drops the decimals that say nothing: `10K` instead of `10.00K`, `1.5M` instead of `1.50M`. */
export const compact = (value: number): string => formatNumber(value).replace(/\.?0+(?=\D*$)/, zeros => (zeros.startsWith('.') ? '' : zeros)).replace(/(\.\d)0(?=\D*$)/, '$1');

export const priceText = ({ amount, currency }: Price): string => `${compact(amount)} ${currency}`;

export const skillPrice = (id: string): string => priceText(SKILL_UPGRADES[id].cost);

/** A price in a table: the amount, then the icon of its currency. */
export const priceCell = ({ amount, currency }: Price): GuideRichCell => ({ currency, text: compact(amount) });

/** Name, price and effect of a skill or an upgrade, for a `DataTable`. */
export const purchaseRow = ({ cost, description, icon, name }: Pick<Upgrade, 'cost' | 'description' | 'icon' | 'name'>): GuideCell[] => [
	{ icon, text: name.trim() },
	priceCell(cost),
	description,
];

export const skillRows = (ids: string[]): GuideCell[][] => ids.map(id => purchaseRow(SKILL_UPGRADES[id]));

export const upgradeRows = (ids: string[]): GuideCell[][] => ids.map(id => purchaseRow(UPGRADES[id]));
