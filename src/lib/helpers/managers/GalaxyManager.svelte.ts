import {
	CHARTS_NEEDED,
	CHARTS_PART,
	PAID_PART_IDS,
	PAID_PARTS,
	type PaidPartId,
	PART_IDS,
	type PartId,
	SHIPYARD_ELEMENTS,
	STAR_CHART_TARGETS,
} from '#data/starship.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import type { GalaxyState } from '#lib/types/game.js';

/** Everything here is kept through every prestige. */
class GalaxyManager {
	/** Ids of the measured stars, one per chart. */
	charts = $state.raw<string[]>([]);
	/** Whether the shipyard's presentation already played. */
	introSeen = $state(false);
	/** Amount of each paid part's price already poured, in the currency of that price. */
	parts = $state.raw<Partial<Record<PaidPartId, number>>>({});

	unlocked = $derived(SHIPYARD_ELEMENTS.every(z => periodicManager.identifiedSet.has(z)));

	/** Fraction from 0 to 1 of every part, the shape the 3D ship takes. */
	progress = $derived.by(
		(): Record<PartId, number> =>
			Object.fromEntries(PART_IDS.map(id => [id, id === 'charts' ? this.charts.length / CHARTS_NEEDED : (this.parts[id] ?? 0) / PAID_PARTS[id].price.amount])) as Record<PartId, number>,
	);

	shipReady = $derived(PART_IDS.every(id => this.progress[id] === 1));

	/** First chart target not measured yet, in the targets' order, null once all are. */
	nextChart = $derived(STAR_CHART_TARGETS.find(id => !this.charts.includes(id)) ?? null);

	/** Measures a chart target, in any order, once per star and only through the finished telescope. Returns whether it was added. */
	chart(starId: string): boolean {
		if (this.progress[CHARTS_PART] < 1 || !STAR_CHART_TARGETS.includes(starId) || this.charts.includes(starId)) return false;
		this.charts = [...this.charts, starId];
		return true;
	}

	/** Pays up to `fraction` of the part's price, limited by what is left and by what is held. Returns the share of the price it paid. */
	pourPart(id: PaidPartId, fraction: number): number {
		const { elements, price } = PAID_PARTS[id];
		if (!this.unlocked || !elements.every(z => periodicManager.identifiedSet.has(z))) return 0;
		const paid = this.parts[id] ?? 0;
		const asked = fraction * price.amount;
		const left = price.amount - paid;
		const amount = Math.min(asked, left, currenciesManager.getAmount(price.currency));
		if (!(amount > 0)) return 0;
		currenciesManager.remove(price.currency, amount);
		/** The paid total never leaves [0, price]: a sum of floats can land an ulp under the price, and the part would never read as complete, or an ulp over. */
		this.parts = { ...this.parts, [id]: amount === left ? price.amount : Math.min(price.amount, paid + amount) };
		/** An ask paid in full returns `fraction` itself, `amount / price` can land an ulp under it and read as a short payment. */
		return amount === asked ? fraction : amount / price.amount;
	}

	getState(): GalaxyState {
		return { charts: this.charts, introSeen: this.introSeen, parts: this.parts };
	}

	/** Drops what a tampered or future save can't hold: unknown parts, paid amounts outside [0, price] or not finite, repeated charts and chart ids that are not targets. */
	loadState(state: GalaxyState) {
		const charts = Array.isArray(state.charts) ? state.charts : [];
		this.charts = [...new Set(charts.filter(id => STAR_CHART_TARGETS.includes(id)))];
		this.introSeen = state.introSeen === true;
		this.parts = Object.fromEntries(
			PAID_PART_IDS.flatMap(id => {
				const paid = state.parts?.[id];
				return typeof paid === 'number' && Number.isFinite(paid) && paid > 0 ? [[id, Math.min(paid, PAID_PARTS[id].price.amount)]] : [];
			}),
		);
	}
}

export const galaxyManager = new GalaxyManager();
