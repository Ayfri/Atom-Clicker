import { NEARBY_STARS, starDistance } from '#data/stars.js';
import {
	CHARTS_NEEDED,
	CHARTS_PART,
	DRIVE,
	flightMs,
	PAID_PART_IDS,
	PAID_PARTS,
	type PaidPartId,
	PART_IDS,
	type PartId,
	SHIPYARD_ELEMENTS,
	STAR_CHART_TARGETS,
	SUPPORTED_BY_HULL,
} from '#data/starship.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import type { GalaxyFlight, GalaxyState } from '#lib/types/game.js';

/** Systems the ship already knows the way to: a flight to one of them takes `HOP_MS` whatever the distance. */
const HOMES: readonly string[] = ['sol'];

/** Everything here is kept through every prestige. */
class GalaxyManager {
	/** Ids of the measured stars, one per chart. */
	charts = $state.raw<string[]>([]);
	/** The flight under way, null while the ship is parked. */
	flight = $state.raw<GalaxyFlight | null>(null);
	/** Whether the shipyard's presentation already played. */
	introSeen = $state(false);
	/** The last landing of this session, never saved: the arrival toast and animation react to it, a save load clears it. */
	landed = $state.raw<{ at: number; star: string } | null>(null);
	/** Where the ship is, or the star it left while a flight is under way. */
	location = $state('sol');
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

	/** The ship is parked by the Earth, where the Cosmos draws it. */
	home = $derived(this.flight === null && this.location === 'sol');

	/** Measured stars of a kind the hull survives, within the drive's reach of Sol, in catalogue order. */
	reachable = $derived(
		NEARBY_STARS.filter(star => this.charts.includes(star.id) && SUPPORTED_BY_HULL.includes(star.kind) && starDistance('sol', star.id) <= DRIVE.reach).map(star => star.id),
	);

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

	canLaunch(starId: string): boolean {
		return this.shipReady && this.flight === null && starId !== this.location && (starId === 'sol' || this.reachable.includes(starId));
	}

	/** Flight time from the ship's location to `starId`, in milliseconds. */
	flightTime(starId: string): number {
		return flightMs(this.location, starId, HOMES);
	}

	/** Sends the ship to `starId` at clock time `now`. Returns whether it left. */
	launch(starId: string, now: number): boolean {
		if (!this.canLaunch(starId)) return false;
		this.flight = { arrivesAt: now + this.flightTime(starId), departedAt: now, from: this.location, to: starId };
		return true;
	}

	/** Lands the flight once its time has come, also one that ended while the game was closed. */
	tick(now: number) {
		if (this.flight === null) return;
		/** A clock corrected backwards would otherwise freeze the countdown at the whole flight. */
		if (now < this.flight.departedAt) this.flight = { ...this.flight, arrivesAt: now + this.flight.arrivesAt - this.flight.departedAt, departedAt: now };
		if (now < this.flight.arrivesAt) return;
		this.landed = { at: this.flight.arrivesAt, star: this.flight.to };
		this.location = this.flight.to;
		this.flight = null;
	}

	getState(): GalaxyState {
		return { charts: this.charts, flight: this.flight, introSeen: this.introSeen, location: this.location, parts: this.parts };
	}

	/**
	 * Drops what a tampered or future save can't hold: unknown parts, paid amounts outside [0, price] or not finite, repeated charts and chart ids
	 * that are not targets, a location that is neither Sol nor a measured star, and a flight that doesn't leave from that location, ends
	 * before it starts or heads for a star the ship can't reach. A kept flight keeps its times as saved: a shortened one is not repaired here.
	 * A load never sets `landed`, only `tick` does.
	 */
	loadState(state: GalaxyState) {
		const charts = Array.isArray(state.charts) ? state.charts : [];
		this.charts = [...new Set(charts.filter(id => STAR_CHART_TARGETS.includes(id)))];
		this.location = state.location === 'sol' || this.charts.includes(state.location) ? state.location : 'sol';
		const flight = state.flight;
		this.flight =
			flight &&
			Number.isFinite(flight.arrivesAt) &&
			Number.isFinite(flight.departedAt) &&
			flight.arrivesAt >= flight.departedAt &&
			flight.from === this.location &&
			flight.to !== flight.from &&
			(flight.to === 'sol' || this.reachable.includes(flight.to))
				? { arrivesAt: flight.arrivesAt, departedAt: flight.departedAt, from: flight.from, to: flight.to }
				: null;
		this.landed = null;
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
