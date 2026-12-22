import { ELEMENTS, elementStat, FAMILIES, STAT_LABELS, type Element } from '#data/elements.js';
import { DECAY_EVENTS_PER_SECOND, DECAY_SITES, MAX_UNREAD, type SiteId } from '#data/sites.js';
import { periodicManager, type SiteStatus } from '#helpers/managers/PeriodicManager.svelte.js';
import { formatNumber } from '#lib/utils.js';

export function eta(seconds: number): string {
	if (!Number.isFinite(seconds)) return 'stalled';
	if (seconds < 3600) return `~${Math.max(1, Math.round(seconds / 60))}m`;
	if (seconds < 86_400 * 2) return `~${Math.round(seconds / 3600)}h`;
	return `~${Math.round(seconds / 86_400)}d`;
}

/** A save forged past the cap before it existed holds more unread elements than the cap, and needs several reads. */
export function fullText(unread: number[]): string {
	if (unread.length === MAX_UNREAD) return `Read ${unread.map(z => ELEMENTS[z - 1].name).join(' or ')} to keep forging`;
	return `Read ${unread.length - MAX_UNREAD + 1} of its elements to keep forging`;
}

/** Lamp rates are tiny per element: two decimals would round most of them to 0. */
export const rateText = (rate: number) => (rate >= 0.01 ? formatNumber(rate) : rate.toPrecision(2));

export const bonusText = (target: Element) => `+${FAMILIES[target.family].step}% ${STAT_LABELS[elementStat(target)]}`;

export function studyGains(id: SiteId, kind: SiteStatus['kind']): string {
	return [
		...(kind === 'done' ? [] : [`×${periodicManager.forge(id).level + 2} synthesis speed`]),
		...(DECAY_SITES.includes(id) ? [`+${DECAY_EVENTS_PER_SECOND} Decay events/s`] : []),
	].join(', ');
}

/** Going from level L to L + 1 takes the rate from ×(L + 1) to ×(L + 2). */
export function speedUp(id: SiteId): string {
	const { level } = periodicManager.forge(id);
	return `×${+((level + 2) / (level + 1)).toFixed(2)}`;
}
