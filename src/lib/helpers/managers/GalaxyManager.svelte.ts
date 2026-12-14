import { bodyStudyCost, STUDY_MS } from '#data/cosmos.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { starDistance, STARS_BY_ID } from '#data/stars.js';
import {
	CHARTS_NEEDED,
	CHARTS_PART,
	COLONY_COLONISTS,
	COLONY_PIECE_MS,
	COLONY_PIECES,
	DRIVE,
	firstCrossing,
	flightMs,
	frontier,
	nextCrossing,
	PAID_PART_IDS,
	PAID_PARTS,
	type PaidPartId,
	PART_IDS,
	type PartId,
	SHIELD_HOLD_MS,
	SHIELD_IDS,
	type ShieldId,
	SHIELDS,
	SHIPYARD_ELEMENTS,
	STAR_CHART_TARGETS,
	SUPPORTED_BY_HULL,
	tripMs,
} from '#data/starship.js';
import { type GeneratedBody, type GeneratedSystem, generateSystem, passOf } from '#data/systems.js';
import { mul } from '#helpers/effects.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import type { EffectSource, EffectStat, GalaxyColony, GalaxyColonyPiece, GalaxyFlight, GalaxyScan, GalaxyState, GalaxyTrip } from '#lib/types/game.js';

/** The sweep that hears the body has started, going by the pieces paid: a load has no clock. */
const isOpen = ({ bodies }: GeneratedSystem, index: number, paid: number) => {
	const body = bodies[index];
	return Number.isInteger(index) && body !== undefined && paid >= (passOf(body) === 1 ? 1 : COLONY_PIECES.length);
};

/** A clock corrected backwards would otherwise freeze the countdown of a flight or trip at its whole duration, so it restarts at `now`. */
const restarted = <T extends { arrivesAt: number; departedAt: number }>(leg: T, now: number): T =>
	now < leg.departedAt ? { ...leg, arrivesAt: now + leg.arrivesAt - leg.departedAt, departedAt: now } : leg;

/** Share from 0 to 1 of a piece built at clock time `now`, clamped so a clock set back or forward never leaves that range. */
const pieceShare = (piece: GalaxyColonyPiece, now: number) => Math.min(Math.max((now - piece.at) / piece.ms, 0), 1);

/** Shield ids a save can hold, once each. */
const knownShields = (ids: unknown): ShieldId[] => {
	const known: unknown[] = Array.isArray(ids) ? ids : [];
	return [...new Set(known)].filter((id): id is ShieldId => (SHIELD_IDS as readonly unknown[]).includes(id));
};

/** Everything here is kept through every prestige. */
class GalaxyManager {
	/** The body the ship is at, or left while a trip is under way. Null is the colony world, Sol, or a flight. */
	body = $state<number | null>(null);
	/** Ids of the measured stars, one per chart. */
	charts = $state.raw<string[]>([]);
	/**
	 * In founding order, at most one per star. Each piece keeps the duration it was bought with, so a later speed change never alters a build
	 * under way. `settled` is saved and flips in the same synchronous tick that pays the Colonists, so a save holds both or neither and the
	 * payment happens once.
	 */
	colonies = $state.raw<GalaxyColony[]>([]);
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
	/** Shields bought, each one lets the hull survive one more kind of star. */
	shields = $state.raw<ShieldId[]>([]);
	/** Study level of each surveyed body, by body id (`star:index`). */
	studies = $state.raw<Record<string, number>>({});
	/**
	 * The one body study being run, started at clock time `at`. Never saved, because `getState` writes it as done like the Cosmos does. It is a
	 * timestamp, so the first tick after any gap finishes it whatever the tick rate.
	 */
	studying = $state.raw<{ at: number; id: string } | null>(null);
	/** Colony stars whose sky found the Sun, once each. */
	sunFound = $state.raw<string[]>([]);
	/** Body indices surveyed at each colony star, in survey order, the colony world included. */
	surveyed = $state.raw<Record<string, number[]>>({});
	/** Shields whose reactor test passed, a shield can only be bought once it is here. */
	tested = $state.raw<ShieldId[]>([]);
	/** The trip under way, null while the ship stays. */
	trip = $state.raw<GalaxyTrip | null>(null);

	/**
	 * Milliseconds the core has held the CPM of the shield under test in a row, counted in tick time like `radiationManager.ionizeHold`. The
	 * wall clock never counts, and offline progress never ticks, so time away adds nothing. Not saved, a reload restarts the hold.
	 */
	#heldMs = $state(0);
	/** The shield the hold counts for, so a hold never carries over to another shield. */
	#testing = $state<ShieldId | undefined>(undefined);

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

	/** The star whose system the Cosmos shows: the one the ship is parked at. During any flight the Cosmos shows the Solar System. */
	visiting = $derived(this.flight === null && this.location !== 'sol' ? this.location : null);

	/** Kinds of star the ship survives now: the hull's own and those of the shields bought. */
	supportedKinds = $derived([...SUPPORTED_BY_HULL, ...this.shields.map(id => SHIELDS[id].kind)]);

	/** Every measured star of a kind the ship survives that a chain of such stars links to Sol, see `frontier`. Where a save may hold a colony or the ship. */
	frontier = $derived(frontier(this.charts, this.supportedKinds));

	/** Stars the ship can head for from where it is parked, see `reachableFrom`. */
	reachable = $derived(this.reachableFrom(this.location));

	/** Systems the ship already knows the way to: a flight to one of them takes `HOP_MS` whatever the distance. */
	homes = $derived(['sol', ...this.colonies.map(({ star }) => star)]);

	/** Colonies that are finished and paid, never saved. */
	systems = $derived(this.colonies.filter(({ settled }) => settled).length);

	/** The generated system of the star the ship is at, null at Sol. */
	currentSystem = $derived(this.location === 'sol' ? null : generateSystem(STARS_BY_ID[this.location]));

	/** Every surveyed body of every colony, the colony worlds included. */
	surveyedBodies = $derived(Object.entries(this.surveyed).flatMap(([star, indices]): GeneratedBody[] => indices.map(index => generateSystem(STARS_BY_ID[star]).bodies[index])));

	/** Starlight per second of the surveyed bodies, before the Ionize multiplier and the boost. A body counts from its survey, like a sky object. */
	bodyStarlight = $derived(this.surveyedBodies.reduce((rate, body) => rate + body.starlight * (1 + this.level(body.id)), 0));

	/**
	 * Worlds add up inside one `mul` per stat, because a hundred systems multiplied together would compound past any balance. A body counts
	 * from its survey, a study level adds one more share of its boost.
	 */
	effectSources = $derived.by((): EffectSource[] => {
		const totals = new Map<EffectStat, number>();
		for (const { boost, id } of this.surveyedBodies) totals.set(boost.stat, (totals.get(boost.stat) ?? 0) + boost.amount * (1 + this.level(id)));
		return [{ effects: [...totals].map(([stat, sum]) => mul(stat, 1 + sum)), id: 'galaxy_bodies', name: 'Surveyed worlds' }];
	});

	/** How long the core has held the CPM of the shield under test, updated by each tick. */
	get heldMs() {
		return this.#heldMs;
	}

	/** The shield the hold counts for: the first one not tested whose element is identified, updated by each tick. */
	get testing(): ShieldId | undefined {
		return this.#testing;
	}

	/** The stars of the frontier a ship parked at `star` can head for: the homes, whose route is known, and those within the drive's reach of `star`. */
	reachableFrom(star: string): string[] {
		return this.frontier.filter(id => this.homes.includes(id) || starDistance(star, id) <= DRIVE.reach);
	}

	level(bodyId: string): number {
		return this.studies[bodyId] ?? 0;
	}

	/** Pays the Starlight of the next level of a surveyed body and starts the study at clock time `now`. Returns whether it started. */
	study(bodyId: string, now: number): boolean {
		const body = this.surveyedBodies.find(({ id }) => id === bodyId);
		if (!body || this.studying !== null) return false;
		const cost = bodyStudyCost(body, this.level(bodyId));
		if (currenciesManager.getAmount(CurrenciesTypes.STARLIGHT) < cost) return false;
		currenciesManager.remove(CurrenciesTypes.STARLIGHT, cost);
		this.studying = { at: now, id: bodyId };
		return true;
	}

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

	/** Pays the Colonists of a shield whose reactor test passed and whose element is identified. Returns whether it was bought. */
	buyShield(id: ShieldId): boolean {
		const { colonists, element } = SHIELDS[id];
		if (this.shields.includes(id) || !this.tested.includes(id) || !periodicManager.identifiedSet.has(element)) return false;
		if (currenciesManager.getAmount(CurrenciesTypes.COLONISTS) < colonists) return false;
		currenciesManager.remove(CurrenciesTypes.COLONISTS, colonists);
		this.shields = [...this.shields, id];
		return true;
	}

	canLaunch(starId: string): boolean {
		return this.shipReady && this.flight === null && starId !== this.location && (starId === 'sol' || this.reachable.includes(starId));
	}

	/** Flight time from the ship's location to `starId`, in milliseconds. */
	flightTime(starId: string): number {
		return flightMs(this.location, starId, this.homes);
	}

	/** Sends the ship to `starId` at clock time `now`, which drops a trip under way. Returns whether it left. */
	launch(starId: string, now: number): boolean {
		if (!this.canLaunch(starId)) return false;
		this.flight = { arrivesAt: now + this.flightTime(starId), departedAt: now, from: this.location, to: starId };
		this.trip = null;
		this.body = null;
		return true;
	}

	/** Settles the colony world of the star the ship is parked at. Returns whether it was founded. */
	foundColony(now: number): boolean {
		const system = this.currentSystem;
		if (system === null || this.flight !== null || this.colonyAt(this.location)) return false;
		this.colonies = [...this.colonies, { at: now, pieces: [], settled: false, star: this.location }];
		this.surveyed = { ...this.surveyed, [this.location]: [system.colony] };
		currenciesManager.add(CurrenciesTypes.COLONISTS, system.bodies[system.colony].colonists);
		return true;
	}

	/** Pays the next piece of the colony the ship is at, ready `COLONY_PIECE_MS` later. Returns whether it was paid. */
	buildPiece(now: number): boolean {
		const colony = this.colonyAt(this.location);
		if (!colony || this.flight !== null || colony.pieces.length === COLONY_PIECES.length) return false;
		const previous = colony.pieces.at(-1);
		if (previous && now < previous.at + previous.ms) return false;
		const { price } = COLONY_PIECES[colony.pieces.length];
		if (currenciesManager.getAmount(price.currency) < price.amount) return false;
		currenciesManager.remove(price.currency, price.amount);
		this.colonies = this.colonies.map(entry => (entry === colony ? { ...entry, pieces: [...entry.pieces, { at: now, ms: COLONY_PIECE_MS }] } : entry));
		return true;
	}

	/** Pieces of the colony at `star` that are ready at `now`. */
	colonyBuilt(star: string, now: number): number {
		return this.colonyAt(star)?.pieces.filter(({ at, ms }) => at + ms <= now).length ?? 0;
	}

	/** Build share from 0 to 1 of every piece of the colony at `star`, in `COLONY_PIECES` order: 1 once ready, the running share while it builds, 0 while unpaid. */
	pieceFractions(star: string, now: number): number[] {
		const pieces = this.colonyAt(star)?.pieces ?? [];
		return COLONY_PIECES.map((_, index) => {
			const piece = pieces[index];
			return piece === undefined ? 0 : pieceShare(piece, now);
		});
	}

	/** Ready time of the station (pass 1) or the Comms mast (pass 2) of the colony at `star`, null while unpaid. */
	passStart(star: string, pass: 1 | 2): number | null {
		const piece = this.colonyAt(star)?.pieces[pass === 1 ? 0 : COLONY_PIECES.length - 1];
		return piece === undefined ? null : piece.at + piece.ms;
	}

	/** When the body is detected, null while its sweep is unpaid. */
	detectedAt(star: string, index: number): number | null {
		const system = generateSystem(STARS_BY_ID[star]);
		const start = this.passStart(star, passOf(system.bodies[index]));
		return start === null ? null : firstCrossing(system, index, start);
	}

	/** When the body is located and the ship can go, null while its sweep is unpaid. */
	locatedAt(star: string, index: number): number | null {
		const system = generateSystem(STARS_BY_ID[star]);
		const start = this.passStart(star, passOf(system.bodies[index]));
		return start === null ? null : nextCrossing(system, index, start);
	}

	/** Starts of the beams still turning: one stops once every body it hears is located. */
	beams(star: string, now: number): number[] {
		const { bodies, colony } = generateSystem(STARS_BY_ID[star]);
		return ([1, 2] as const).flatMap(pass => {
			const start = this.passStart(star, pass);
			if (start === null || now < start) return [];
			const last = Math.max(...bodies.flatMap(body => (body.index !== colony && passOf(body) === pass ? [this.locatedAt(star, body.index)!] : [])));
			return now < last ? [start] : [];
		});
	}

	/** Unsurveyed bodies the scanner found here: `detected` is a direction only, the ship can go once it is `located`. */
	signals(now: number): { detected: number[]; located: number[] } {
		const found: { detected: number[]; located: number[] } = { detected: [], located: [] };
		const system = this.currentSystem;
		if (system === null || this.flight !== null) return found;
		const done = this.surveyed[this.location] ?? [];
		for (const { index } of system.bodies) {
			const detected = this.detectedAt(this.location, index);
			if (done.includes(index) || detected === null || now < detected) continue;
			(now < this.locatedAt(this.location, index)! ? found.detected : found.located).push(index);
		}
		return found;
	}

	scan(now: number): GalaxyScan {
		const star = this.visiting;
		return {
			beams: star === null ? [] : this.beams(star, now),
			...this.signals(now),
			starts: star === null ? [null, null] : [this.passStart(star, 1), this.passStart(star, 2)],
		};
	}

	/**
	 * How far the colony at `star` has come, null without one: the bodies of its system, the pieces paid so far, whether it is settled and how
	 * many bodies are surveyed. It reads no clock, so a map can show it without a tick.
	 */
	systemProgress(star: string) {
		const colony = this.colonyAt(star);
		if (!colony) return null;
		return { bodies: generateSystem(STARS_BY_ID[star]).bodies.length, pieces: colony.pieces.length, settled: colony.settled, surveyed: this.surveyed[star]?.length ?? 0 };
	}

	/** Starts a trip to a body the scanner has located or that is already surveyed, the colony world included. Returns whether the ship left. */
	sendShip(bodyIndex: number, now: number): boolean {
		const system = this.currentSystem;
		if (system === null || this.trip !== null || this.flight !== null) return false;
		const from = this.body ?? system.colony;
		if (bodyIndex === from || !(this.surveyed[this.location]?.includes(bodyIndex) || this.signals(now).located.includes(bodyIndex))) return false;
		this.trip = { arrivesAt: now + tripMs(system, from, bodyIndex), departedAt: now, from, to: bodyIndex };
		return true;
	}

	/** Records that the sky of the colony star the ship is parked at found the Sun, once per star. Returns whether it was new. */
	findSun(star: string): boolean {
		if (this.visiting !== star || !this.colonyAt(star) || this.sunFound.includes(star)) return false;
		this.sunFound = [...this.sunFound, star];
		return true;
	}

	/** Surveys the body the ship stands on, which pays its Colonists once and opens the bodies it reveals (a planet's moons, a belt's asteroids). Returns whether it was surveyed. */
	survey(bodyIndex: number): boolean {
		const body = this.currentSystem?.bodies[bodyIndex];
		const done = this.surveyed[this.location] ?? [];
		if (!body || this.trip !== null || this.body !== bodyIndex || done.includes(bodyIndex)) return false;
		this.surveyed = { ...this.surveyed, [this.location]: [...done, bodyIndex] };
		currenciesManager.add(CurrenciesTypes.COLONISTS, body.colonists);
		return true;
	}

	/**
	 * Lands the flight and the trip once their time has come, also ones that ended while the game was closed, then pays the finished colonies.
	 * `deltaMs` is the game time the tick covers, what the reactor test counts. A tick that only moves the clock passes 0.
	 */
	tick(now: number, deltaMs = 0) {
		if (this.flight !== null) {
			const flight = restarted(this.flight, now);
			if (now < flight.arrivesAt) this.flight = flight;
			else {
				this.landed = { at: flight.arrivesAt, star: flight.to };
				this.location = flight.to;
				this.flight = null;
			}
		}
		if (this.trip !== null) {
			const trip = restarted(this.trip, now);
			if (now < trip.arrivesAt) this.trip = trip;
			else {
				this.body = trip.to === this.currentSystem?.colony ? null : trip.to;
				this.trip = null;
			}
		}
		if (this.studying !== null) {
			const { id } = this.studying;
			/** Restarts at `now` when the clock was corrected backwards, like a flight, so a study never waits on a time that already passed. */
			const at = Math.min(this.studying.at, now);
			if (now >= at + STUDY_MS) {
				this.studies = { ...this.studies, [id]: this.level(id) + 1 };
				this.studying = null;
			} else if (at !== this.studying.at) this.studying = { at, id };
		}
		this.testShield(deltaMs);
		/** Pieces restart at `now` when the clock was corrected backwards, like a flight, so a colony never waits on a time that already passed. */
		if (this.colonies.some(({ pieces }) => pieces.some(({ at }) => at > now))) {
			this.colonies = this.colonies.map(colony => ({ ...colony, pieces: colony.pieces.map(piece => (piece.at > now ? { ...piece, at: now } : piece)) }));
		}
		const finished = ({ pieces, settled }: GalaxyColony) => !settled && pieces.length === COLONY_PIECES.length && pieces.every(({ at, ms }) => at + ms <= now);
		const count = this.colonies.filter(finished).length;
		if (count === 0) return;
		currenciesManager.add(CurrenciesTypes.COLONISTS, COLONY_COLONISTS * count);
		this.colonies = this.colonies.map(colony => (finished(colony) ? { ...colony, settled: true } : colony));
	}

	/** A study still running is saved as done, a reload only skips its last seconds. */
	getState(): GalaxyState {
		const studies = this.studying ? { ...this.studies, [this.studying.id]: this.level(this.studying.id) + 1 } : this.studies;
		return {
			body: this.body,
			charts: this.charts,
			colonies: this.colonies,
			flight: this.flight,
			introSeen: this.introSeen,
			location: this.location,
			parts: this.parts,
			shields: this.shields,
			studies,
			sunFound: this.sunFound,
			surveyed: this.surveyed,
			tested: this.tested,
			trip: this.trip,
		};
	}

	/**
	 * Drops what a tampered or future save can't hold, in this order:
	 * - Charts: kept once each, only star chart targets.
	 * - Shields: known ids once each, loaded before the colonies and the location because the stars the ship can reach depend on them.
	 *   A bought shield is also tested.
	 * - Colonies: objects with a finite `at` and a star of the frontier, the first one per star.
	 * - Pieces: objects with a finite `at` and a finite `ms` above 0, cut at the first invalid one and after the last piece of the list.
	 * - Settled: true only for a saved `true` with every piece paid.
	 * - Location: Sol or a star of the frontier.
	 * - Flight: kept when it leaves from the location, ends after it starts and heads for Sol or a star of the frontier.
	 * - Surveyed: one list per colony, whole and unique indices in range, the colony world first. None is dropped for the scanner's timing: a
	 *   load has no clock, and saves made before the scanner hold bodies it would not have opened yet. The audit checks the timing.
	 * - Studies: kept for surveyed bodies only, with a whole level above 0. A study under way is dropped, `getState` saved it as done.
	 * - Body: kept only at a colony without a flight, when its sweep has started. The colony world is null.
	 * - Trip: kept only where a body is kept, leaving from the ship's body for another body that is surveyed or whose sweep has started.
	 * - Sun found: colony stars once each, a missing list is none.
	 * A kept flight or trip keeps its times as saved: a shortened one is not repaired here. A piece starting in the future is re-anchored by `tick`.
	 * A load never sets `landed`, never pays and restarts the reactor hold.
	 */
	loadState(state: GalaxyState) {
		const charts = Array.isArray(state.charts) ? state.charts : [];
		this.charts = [...new Set(charts.filter(id => STAR_CHART_TARGETS.includes(id)))];
		this.shields = knownShields(state.shields);
		this.tested = knownShields([...this.shields, ...(Array.isArray(state.tested) ? state.tested : [])]);
		this.#heldMs = 0;
		this.#testing = undefined;
		const colonies: GalaxyColony[] = [];
		for (const colony of Array.isArray(state.colonies) ? state.colonies : []) {
			if (!Number.isFinite(colony?.at) || !this.frontier.includes(colony.star) || colonies.some(({ star }) => star === colony.star)) continue;
			const pieces: GalaxyColonyPiece[] = [];
			for (const piece of Array.isArray(colony.pieces) ? colony.pieces : []) {
				if (!(Number.isFinite(piece?.at) && Number.isFinite(piece.ms) && piece.ms > 0) || pieces.length === COLONY_PIECES.length) break;
				pieces.push({ at: piece.at, ms: piece.ms });
			}
			colonies.push({ at: colony.at, pieces, settled: colony.settled === true && pieces.length === COLONY_PIECES.length, star: colony.star });
		}
		this.colonies = colonies;
		const found: unknown[] = Array.isArray(state.sunFound) ? state.sunFound : [];
		this.sunFound = [...new Set(found)].filter((star): star is string => colonies.some(colony => colony.star === star));
		this.location = state.location === 'sol' || this.frontier.includes(state.location) ? state.location : 'sol';
		const flight = state.flight;
		this.flight =
			flight &&
			Number.isFinite(flight.arrivesAt) &&
			Number.isFinite(flight.departedAt) &&
			flight.arrivesAt >= flight.departedAt &&
			flight.from === this.location &&
			flight.to !== flight.from &&
			(flight.to === 'sol' || this.frontier.includes(flight.to))
				? { arrivesAt: flight.arrivesAt, departedAt: flight.departedAt, from: flight.from, to: flight.to }
				: null;
		this.surveyed = Object.fromEntries(
			colonies.map(({ star }) => {
				const system = generateSystem(STARS_BY_ID[star]);
				const saved: unknown[] = Array.isArray(state.surveyed?.[star]) ? state.surveyed[star] : [];
				const indices = [...new Set(saved.filter((index): index is number => typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < system.bodies.length))];
				return [star, indices.includes(system.colony) ? indices : [system.colony, ...indices]];
			}),
		);
		const surveyedIds = new Set(this.surveyedBodies.map(({ id }) => id));
		this.studies = Object.fromEntries(Object.entries(state.studies ?? {}).filter(([id, level]) => surveyedIds.has(id) && Number.isSafeInteger(level) && level > 0));
		this.studying = null;
		const here = this.flight === null && this.colonyAt(this.location) ? this.currentSystem : null;
		const done = this.surveyed[this.location] ?? [];
		const paidHere = this.paidPieces(this.location);
		this.body = here !== null && state.body !== null && state.body !== here.colony && isOpen(here, state.body, paidHere) ? state.body : null;
		const trip = state.trip;
		this.trip =
			here !== null &&
			trip &&
			Number.isFinite(trip.arrivesAt) &&
			Number.isFinite(trip.departedAt) &&
			trip.arrivesAt >= trip.departedAt &&
			trip.from === (this.body ?? here.colony) &&
			trip.to !== trip.from &&
			(done.includes(trip.to) || isOpen(here, trip.to, paidHere))
				? { arrivesAt: trip.arrivesAt, departedAt: trip.departedAt, from: trip.from, to: trip.to }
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

	/**
	 * Adds the tick to the hold while the core stays at the CPM of the first untested shield whose element is identified, or restarts it. A
	 * locked shield never blocks a later one, and one shared hold restarts whenever the shield under test changes.
	 */
	private testShield(deltaMs: number) {
		const id = SHIELD_IDS.find(shield => !this.tested.includes(shield) && periodicManager.identifiedSet.has(SHIELDS[shield].element));
		if (id !== this.#testing) {
			this.#testing = id;
			this.#heldMs = 0;
		}
		if (id === undefined) return;
		this.#heldMs = radiationManager.currentCpm >= SHIELDS[id].cpm ? this.#heldMs + deltaMs : 0;
		if (this.#heldMs < SHIELD_HOLD_MS) return;
		this.tested = [...this.tested, id];
		this.#heldMs = 0;
	}

	private colonyAt(star: string) {
		return this.colonies.find(colony => colony.star === star);
	}

	/** Pieces paid, built or not. */
	private paidPieces(star: string) {
		return this.colonyAt(star)?.pieces.length ?? 0;
	}
}

export const galaxyManager = new GalaxyManager();

cosmosManager.extraStarlight = () => galaxyManager.bodyStarlight;
